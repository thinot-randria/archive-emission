
import logging
import os
import shutil
import subprocess
import tempfile

from pathlib import Path

from django.conf import settings
from groq import Groq

from .models import Transcription, Segment


logger = logging.getLogger(__name__)


# Configuration de la transcription en ligne
MODELE_TRANSCRIPTION = "whisper-large-v3-turbo"
MOTEUR_TRANSCRIPTION = "Groq"

# Limite prudente pour les fichiers envoyés à l'API
TAILLE_MAX_AUDIO = 24 * 1024 * 1024

# Client Groq initialisé une seule fois
_client_groq = None


def obtenir_client_groq():
    """
    Initialise le client Groq une seule fois.
    La clé API est récupérée depuis les paramètres Django
    ou depuis les variables d'environnement.
    """
    global _client_groq

    if _client_groq is None:
        cle_api = (
            getattr(settings, "GROQ_API_KEY", None)
            or os.environ.get("GROQ_API_KEY")
        )

        if not cle_api:
            raise RuntimeError(
                "La clé GROQ_API_KEY est absente de la configuration."
            )

        _client_groq = Groq(
            api_key=cle_api,
            timeout=600.0,
            max_retries=2,
        )

        logger.info("Client Groq initialisé.")

    return _client_groq


def liberer_modele():
    """
    Conservée pour compatibilité avec les anciens appels.
    Groq fonctionne en ligne : aucun modèle local à libérer.
    """
    logger.info(
        "Aucun modèle local à libérer : transcription via Groq."
    )


def extraire_audio(chemin_video):
    """
    Extrait l'audio de la vidéo en MP3 mono 16 kHz.
    """
    ffmpeg = shutil.which("ffmpeg")

    if not ffmpeg:
        raise RuntimeError(
            "FFmpeg est introuvable sur le système."
        )

    chemin_video = Path(chemin_video)

    if not chemin_video.is_file():
        raise FileNotFoundError(
            f"Vidéo introuvable : {chemin_video}"
        )

    fichier_temporaire = tempfile.NamedTemporaryFile(
        suffix=".mp3",
        delete=False,
    )

    chemin_audio = fichier_temporaire.name
    fichier_temporaire.close()

    try:
        subprocess.run(
            [
                ffmpeg,
                "-y",
                "-i", str(chemin_video),
                "-vn",
                "-ac", "1",
                "-ar", "16000",
                "-b:a", "64k",
                "-c:a", "libmp3lame",
                chemin_audio,
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=3600,
            check=True,
        )

        taille_audio = Path(chemin_audio).stat().st_size

        logger.info(
            "Audio extrait : %.2f Mo",
            taille_audio / (1024 * 1024),
        )

        return chemin_audio

    except subprocess.TimeoutExpired as erreur:
        Path(chemin_audio).unlink(missing_ok=True)

        raise RuntimeError(
            "L'extraction audio a dépassé le délai autorisé."
        ) from erreur

    except subprocess.CalledProcessError as erreur:
        Path(chemin_audio).unlink(missing_ok=True)

        logger.error(
            "Erreur FFmpeg : %s",
            erreur.stderr,
        )

        raise RuntimeError(
            "Impossible d'extraire l'audio de la vidéo."
        ) from erreur

    except Exception:
        Path(chemin_audio).unlink(missing_ok=True)
        raise


def obtenir_valeur_segment(segment, cle, attribut, valeur_defaut=None):
    """
    Récupère une valeur depuis un segment Groq.
    Compatible avec les dictionnaires et les objets.
    """
    if isinstance(segment, dict):
        return segment.get(cle, valeur_defaut)

    return getattr(segment, attribut, valeur_defaut)


def obtenir_valeur_resultat(resultat, cle, valeur_defaut=None):
    """
    Récupère une valeur depuis la réponse Groq.
    Compatible avec les dictionnaires et les objets.
    """
    if isinstance(resultat, dict):
        return resultat.get(cle, valeur_defaut)

    return getattr(resultat, cle, valeur_defaut)


def transcrire_audio(chemin_audio):
    """
    Transcrit un fichier audio avec Groq Speech-to-Text.

    Retourne la langue détectée et les segments horodatés.
    Les temps sont convertis en millisecondes.
    """
    chemin_audio = Path(chemin_audio)

    if not chemin_audio.is_file():
        raise FileNotFoundError(
            f"Fichier audio introuvable : {chemin_audio}"
        )

    taille_audio = chemin_audio.stat().st_size

    if taille_audio > TAILLE_MAX_AUDIO:
        raise RuntimeError(
            "Le fichier audio dépasse la limite de 24 Mo "
            "prévue pour cette première intégration Groq. "
            "Un découpage automatique sera nécessaire."
        )

    client = obtenir_client_groq()

    logger.info(
        "Début de la transcription en ligne avec Groq : %s",
        chemin_audio,
    )

    try:
        with open(chemin_audio, "rb") as fichier:
            resultat = client.audio.transcriptions.create(
                file=(chemin_audio.name, fichier.read()),
                model=MODELE_TRANSCRIPTION,
                response_format="verbose_json",
                timestamp_granularities=["segment"],
                temperature=0.0,
            )

    except Exception:
        logger.exception(
            "Erreur lors de la transcription avec Groq."
        )
        raise

    segments_enregistres = []

    segments_api = (
        obtenir_valeur_resultat(resultat, "segments", [])
        or []
    )

    for segment in segments_api:
        debut = obtenir_valeur_segment(
            segment, "start", "start", 0
        )
        fin = obtenir_valeur_segment(
            segment, "end", "end", 0
        )
        texte = obtenir_valeur_segment(
            segment, "text", "text", ""
        )

        try:
            debut = float(debut)
            fin = float(fin)
            texte = str(texte).strip()
        except (TypeError, ValueError):
            logger.warning(
                "Segment Groq ignoré car ses données sont invalides : %s",
                segment,
            )
            continue

        if not texte:
            continue

        if debut < 0 or fin <= debut:
            logger.warning(
                "Segment Groq ignoré car ses timestamps sont invalides."
            )
            continue

        segments_enregistres.append({
            "numero": len(segments_enregistres) + 1,
            "debut_ms": round(debut * 1000),
            "fin_ms": round(fin * 1000),
            "texte": texte,
        })

    langue = (
        obtenir_valeur_resultat(resultat, "language")
        or "inconnue"
    )

    if not segments_enregistres:
        raise RuntimeError(
            "Groq n'a retourné aucun segment horodaté. "
            "La transcription ne peut pas être enregistrée."
        )

    logger.info(
        "Transcription Groq terminée : %s segments, langue %s",
        len(segments_enregistres),
        langue,
    )

    return {
        "langue": langue,
        "segments": segments_enregistres,
    }


def enregistrer_transcription(emission, resultat):
    """
    Enregistre la transcription et ses segments dans PostgreSQL.
    """
    from django.db import transaction

    try:
        with transaction.atomic():

            transcription = Transcription.objects.create(
                emission=emission,
                langue=resultat["langue"],
                moteur=MOTEUR_TRANSCRIPTION,
                version_moteur=MODELE_TRANSCRIPTION,
                statut=Transcription.Statut.EN_COURS,
            )

            segments = []

            for donnees in resultat["segments"]:
                segments.append(
                    Segment(
                        transcription=transcription,
                        numero=donnees["numero"],
                        debut_ms=donnees["debut_ms"],
                        fin_ms=donnees["fin_ms"],
                        texte=donnees["texte"],
                    )
                )

            Segment.objects.bulk_create(segments)

            transcription.statut = Transcription.Statut.TERMINEE
            transcription.save(
                update_fields=["statut", "date_modification"]
            )

        logger.info(
            "Transcription enregistrée : %s segments pour l'émission %s",
            len(segments),
            emission.id,
        )

        return transcription

    except Exception:
        logger.exception(
            "Erreur lors de l'enregistrement de la transcription."
        )
        raise


def transcrire_emission(emission):
    """
    Lance le processus complet de transcription d'une émission
    avec Groq Speech-to-Text.
    """
    chemin_video = Path(settings.MEDIA_ROOT) / emission.chemin_video

    if not chemin_video.is_file():
        raise FileNotFoundError(
            f"Vidéo introuvable : {chemin_video}"
        )

    chemin_audio = None

    try:
        logger.info(
            "Début du traitement de l'émission : %s",
            emission.id,
        )

        # 1. Extraction audio avec FFmpeg
        chemin_audio = extraire_audio(chemin_video)

        # 2. Transcription en ligne avec Groq
        resultat = transcrire_audio(chemin_audio)

        # 3. Enregistrement dans PostgreSQL
        transcription = enregistrer_transcription(
            emission,
            resultat,
        )

        logger.info(
            "Traitement terminé pour l'émission : %s",
            emission.id,
        )

        return transcription

    finally:
        # 4. Suppression du fichier audio temporaire
        if chemin_audio:
            Path(chemin_audio).unlink(missing_ok=True)
            logger.info("Fichier audio temporaire supprimé.")
