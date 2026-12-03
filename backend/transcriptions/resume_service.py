import logging
import os

from django.db import transaction
from groq import Groq

from .models import Resume


logger = logging.getLogger(__name__)


# ============================================================
# CONFIGURATION GROQ
# ============================================================

GROQ_MODELE = "openai/gpt-oss-20b"
GROQ_TIMEOUT = 120

# Limite du texte envoyé à l'API pour éviter de consommer
# trop de tokens et de dépasser les quotas gratuits.
LONGUEUR_MAX_ENTREE = 12000


# ============================================================
# CONSTRUCTION DE LA TRANSCRIPTION
# ============================================================

def construire_texte_transcription(transcription):
    """
    Construit le texte à résumer à partir des segments.

    Les segments sont conservés dans leur ordre chronologique.
    """

    segments = transcription.segments.order_by("numero")

    lignes = []

    for segment in segments.iterator():
        texte = segment.texte.strip()

        if texte:
            lignes.append(texte)

    texte_complet = "\n".join(lignes).strip()

    if not texte_complet:
        raise ValueError(
            "Impossible de générer un résumé : "
            "la transcription ne contient aucun texte."
        )

    if len(texte_complet) > LONGUEUR_MAX_ENTREE:
        logger.warning(
            "Transcription trop longue (%s caractères). "
            "Le texte sera tronqué à %s caractères.",
            len(texte_complet),
            LONGUEUR_MAX_ENTREE,
        )

        texte_complet = texte_complet[:LONGUEUR_MAX_ENTREE]

    return texte_complet


# ============================================================
# APPEL API GROQ
# ============================================================

def appeler_groq(texte):
    """
    Envoie la transcription à Groq et récupère le résumé final.

    Aucun modèle IA n'est chargé sur le PC.
    """

    api_key = os.getenv("GROQ_API_KEY")

    if not api_key:
        raise RuntimeError(
            "La clé GROQ_API_KEY est absente de l'environnement."
        )

    client = Groq(
        api_key=api_key,
        timeout=GROQ_TIMEOUT,
    )

    prompt_systeme = """
Tu es un assistant spécialisé dans l'archivage audiovisuel
et la synthèse de programmes de télévision et de radio.

Tu dois produire un résumé fidèle et professionnel
d'une transcription d'émission.

Consignes :
- Rédige uniquement en français.
- Identifie les informations essentielles.
- Conserve les noms, lieux, dates et chiffres importants.
- Ne crée aucune information absente de la transcription.
- Ne déduis pas des faits qui ne sont pas explicitement présents.
- Évite les répétitions et les formulations inutiles.
- Organise les informations dans un texte clair et cohérent.
- Adapte la longueur du résumé à la quantité d'informations.
- Retourne uniquement le résumé final.
- N'ajoute pas de commentaire sur ton travail.
""".strip()

    prompt_utilisateur = f"""
Voici la transcription d'une émission audiovisuelle.

TRANSCRIPTION :
{texte}

Produis maintenant un résumé fidèle, clair et professionnel
en français.
""".strip()

    try:

        reponse = client.chat.completions.create(
            model=GROQ_MODELE,
            messages=[
                {
                    "role": "system",
                    "content": prompt_systeme,
                },
                {
                    "role": "user",
                    "content": prompt_utilisateur,
                },
            ],
            temperature=0.2,
            max_completion_tokens=1200,
        )

    except Exception as erreur:

        logger.exception(
            "Erreur lors de l'appel à l'API Groq."
        )

        raise RuntimeError(
            f"Impossible de générer le résumé avec Groq : {erreur}"
        ) from erreur

    if not reponse.choices:
        raise RuntimeError(
            "Groq n'a retourné aucun choix de réponse."
        )

    contenu = reponse.choices[0].message.content

    if not contenu or not contenu.strip():
        raise RuntimeError(
            "Groq a retourné un résumé vide."
        )

    return contenu.strip()


# ============================================================
# GENERATION ET SAUVEGARDE DU RESUME
# ============================================================

def generer_resume(transcription):
    """
    Génère et enregistre le résumé d'une transcription.

    L'échec du résumé reste indépendant de la transcription.
    """

    resume = None

    try:

        with transaction.atomic():

            resume, _ = Resume.objects.get_or_create(
                transcription=transcription,
                defaults={
                    "statut": Resume.Statut.EN_ATTENTE,
                    "moteur": "Groq",
                    "modele": GROQ_MODELE,
                },
            )

            resume.statut = Resume.Statut.EN_COURS
            resume.moteur = "Groq"
            resume.modele = GROQ_MODELE
            resume.message_erreur = ""

            resume.save(
                update_fields=[
                    "statut",
                    "moteur",
                    "modele",
                    "message_erreur",
                    "date_modification",
                ]
            )

        # Récupération du texte de transcription.
        texte = construire_texte_transcription(transcription)

        # Génération du résumé par l'API distante.
        resultat = appeler_groq(texte)

        # Enregistrement du résumé.
        resume.texte = resultat
        resume.statut = Resume.Statut.TERMINE
        resume.moteur = "Groq"
        resume.modele = GROQ_MODELE
        resume.message_erreur = ""

        resume.save(
            update_fields=[
                "texte",
                "statut",
                "moteur",
                "modele",
                "message_erreur",
                "date_modification",
            ]
        )

        logger.info(
            "Résumé Groq généré pour la transcription %s.",
            transcription.id,
        )

        return resume

    except Exception as erreur:

        logger.exception(
            "Échec de la génération du résumé "
            "pour la transcription %s.",
            transcription.id,
        )

        if resume is not None:

            resume.statut = Resume.Statut.ERREUR
            resume.moteur = "Groq"
            resume.modele = GROQ_MODELE
            resume.message_erreur = str(erreur)[:10000]

            resume.save(
                update_fields=[
                    "statut",
                    "moteur",
                    "modele",
                    "message_erreur",
                    "date_modification",
                ]
            )

        # L'échec du résumé ne provoque pas une nouvelle
        # tentative de transcription.
        return None