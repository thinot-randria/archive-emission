import json
import shutil
import subprocess
import uuid

from pathlib import Path

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.utils import timezone


FORMATS_AUTORISES = {".mp4", ".mkv", ".avi", ".mov", ".webm"}
TAILLE_MAXIMALE = 5 * 1024 * 1024 * 1024


def importer_fichier_video(fichier):
    """Vérifie, stocke et analyse une vidéo avec FFprobe."""

    extension = Path(fichier.name).suffix.lower()

    if extension not in FORMATS_AUTORISES:
        raise ValueError(
            "Format non autorisé. Formats acceptés : MP4, MKV, AVI, MOV et WEBM."
        )

    if fichier.size <= 0:
        raise ValueError("Le fichier vidéo est vide.")

    if fichier.size > TAILLE_MAXIMALE:
        raise ValueError("La taille maximale autorisée est de 5 Go.")

    ffprobe = shutil.which("ffprobe")

    if not ffprobe:
        raise RuntimeError("FFprobe est introuvable sur le système.")

    maintenant = timezone.now()
    nom_unique = f"{uuid.uuid4().hex}{extension}"

    chemin_relatif = Path(
        str(maintenant.year),
        f"{maintenant.month:02d}",
        nom_unique,
    ).as_posix()

    stockage = FileSystemStorage(location=settings.MEDIA_ROOT)
    nom_enregistre = stockage.save(chemin_relatif, fichier)

    try:
        try:
            resultat = subprocess.run(
                [
                    ffprobe,
                    "-v", "error",
                    "-show_entries", "format=duration",
                    "-show_streams",
                    "-of", "json",
                    stockage.path(nom_enregistre),
                ],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=120,
                check=True,
            )

        except subprocess.TimeoutExpired as erreur:
            raise ValueError(
                "L'analyse vidéo a dépassé le délai autorisé."
            ) from erreur

        except subprocess.CalledProcessError as erreur:
            raise ValueError(
                "Le fichier vidéo est illisible ou invalide."
            ) from erreur

        try:
            informations = json.loads(resultat.stdout)

        except json.JSONDecodeError as erreur:
            raise ValueError(
                "La réponse de FFprobe est invalide."
            ) from erreur

        flux_video = [
            flux
            for flux in informations.get("streams", [])
            if flux.get("codec_type") == "video"
        ]

        if not flux_video:
            raise ValueError(
                "Le fichier ne contient aucun flux vidéo."
            )

        duree = informations.get("format", {}).get("duration")

        if duree is None:
            duree = flux_video[0].get("duration")

        if duree is None:
            raise ValueError(
                "Impossible de déterminer la durée vidéo."
            )

        duree_secondes = float(duree)

        if duree_secondes <= 0:
            raise ValueError(
                "La durée de la vidéo est invalide."
            )

        return nom_enregistre, round(duree_secondes)

    except Exception:
        stockage.delete(nom_enregistre)
        raise


def generer_miniature_video(chemin_video, duree_secondes):
    """
    Extrait une image JPG représentative de la vidéo avec FFmpeg.
    Retourne le chemin relatif de la miniature.
    """

    ffmpeg = shutil.which("ffmpeg")

    if not ffmpeg:
        raise RuntimeError(
            "FFmpeg est introuvable sur le système."
        )

    stockage = FileSystemStorage(location=settings.MEDIA_ROOT)

    chemin_source = Path(stockage.path(chemin_video))

    if not chemin_source.exists():
        raise FileNotFoundError(
            "Le fichier vidéo est introuvable."
        )

    nom_miniature = f"{chemin_source.stem}_miniature.jpg"

    chemin_destination = chemin_source.with_name(nom_miniature)

    chemin_relatif = chemin_destination.relative_to(
        Path(settings.MEDIA_ROOT)
    ).as_posix()

    # On choisit une image située à environ 10 % de la vidéo.
    # Pour les vidéos très courtes, on utilise une position de 0,5 seconde.
    instant = max(0.5, float(duree_secondes) * 0.10)

    # Évite de dépasser la fin de la vidéo.
    instant = min(instant, max(0, float(duree_secondes) - 0.1))

    commande = [
        ffmpeg,
        "-y",
        "-ss", str(instant),
        "-i", str(chemin_source),
        "-frames:v", "1",
        "-vf", "scale=640:-2",
        "-q:v", "2",
        str(chemin_destination),
    ]

    try:
        resultat = subprocess.run(
            commande,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=60,
            check=True,
        )

    except subprocess.TimeoutExpired as erreur:
        raise RuntimeError(
            "La génération de la miniature a dépassé le délai autorisé."
        ) from erreur

    except subprocess.CalledProcessError as erreur:
        raise RuntimeError(
            "FFmpeg n'a pas réussi à générer la miniature."
        ) from erreur

    if not chemin_destination.exists() or chemin_destination.stat().st_size == 0:
        raise RuntimeError(
            "La miniature vidéo n'a pas été créée correctement."
        )

    return chemin_relatif