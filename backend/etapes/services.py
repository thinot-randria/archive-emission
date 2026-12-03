
import logging

from django.db import transaction
from django.utils import timezone

from emissions.models import Emission
from etapes.models import TacheTraitement

from transcriptions.services import (
    transcrire_emission,
    liberer_modele,
)
from transcriptions.models import Transcription
from transcriptions.resume_service import generer_resume


logger = logging.getLogger(__name__)


def est_tache_transcription(tache):
    return (
        tache.type_tache
        == TacheTraitement.TypeTache.TRANSCRIPTION
    )


def annuler_tache_non_validee(tache):
    """Annule une tâche si l'émission n'est pas validée."""

    tache.statut = TacheTraitement.Statut.ANNULEE
    tache.date_fin = timezone.now()
    tache.message_erreur = (
        "Traitement annulé : émission en attente de validation administrative."
    )

    tache.save(update_fields=[
        "statut",
        "date_fin",
        "message_erreur",
        "date_modification",
    ])

    if est_tache_transcription(tache):
        Emission.objects.filter(
            pk=tache.emission_id,
            validation_admin=Emission.ValidationAdmin.EN_ATTENTE,
        ).update(
            statut=Emission.Statut.EN_ATTENTE
        )

    logger.info(
        "Tâche %s annulée : émission %s non validée.",
        tache.id,
        tache.emission_id,
    )


def recuperer_transcription_terminee(emission):
    """Récupère la transcription terminée la plus récente."""

    transcription = (
        Transcription.objects
        .filter(
            emission=emission,
            statut=Transcription.Statut.TERMINEE,
        )
        .order_by("-date_creation")
        .first()
    )

    if transcription is None:
        raise ValueError(
            "Impossible de générer le résumé : "
            "aucune transcription terminée n'existe pour cette émission."
        )

    if not transcription.segments.exists():
        raise ValueError(
            "Impossible de générer le résumé : "
            "la transcription ne contient aucun segment."
        )

    return transcription


def traiter_resume(tache):
    """Génère uniquement le résumé Groq."""

    logger.info(
        "Début de la génération indépendante du résumé IA "
        "pour l'émission %s.",
        tache.emission_id,
    )

    transcription = recuperer_transcription_terminee(
        tache.emission
    )

    resume = generer_resume(transcription)

    if resume is None:
        try:
            resume_enregistre = transcription.resume
            detail = resume_enregistre.message_erreur
        except Transcription.resume.RelatedObjectDoesNotExist:
            detail = ""

        raise RuntimeError(
            detail or "La génération du résumé IA a échoué."
        )

    if (
        resume.statut != resume.Statut.TERMINE
        or not resume.texte.strip()
    ):
        raise RuntimeError(
            "Le résumé IA n'a pas été enregistré correctement."
        )

    logger.info(
        "Résumé IA généré avec succès pour l'émission %s.",
        tache.emission_id,
    )

    return resume


def traiter_transcription(tache):
    """
    Transcription vidéo puis tentative de résumé Groq.

    Un échec du résumé ne remet pas en cause
    la réussite de la transcription.
    """

    logger.info(
        "Début de la transcription pour l'émission %s.",
        tache.emission_id,
    )

    transcription = transcrire_emission(tache.emission)

    logger.info(
        "Transcription terminée pour l'émission %s.",
        tache.emission_id,
    )

    modele_libere = True

    try:
        liberer_modele()

        logger.info(
            "Référence au modèle libérée pour l'émission %s.",
            tache.emission_id,
        )

    except Exception:
        modele_libere = False

        logger.exception(
            "Impossible de libérer le modèle pour l'émission %s.",
            tache.emission_id,
        )

    if modele_libere:
        try:
            logger.info(
                "Début de la génération automatique du résumé Groq "
                "pour l'émission %s.",
                tache.emission_id,
            )

            resume = generer_resume(transcription)

            if resume is not None:
                logger.info(
                    "Résumé automatique généré pour l'émission %s.",
                    tache.emission_id,
                )
            else:
                logger.warning(
                    "Résumé non généré pour l'émission %s. "
                    "La transcription reste valide.",
                    tache.emission_id,
                )

        except Exception:
            logger.exception(
                "Erreur pendant la génération automatique du résumé "
                "de l'émission %s. La transcription reste valide.",
                tache.emission_id,
            )

    else:
        logger.warning(
            "Génération du résumé ignorée pour l'émission %s : "
            "la libération du modèle Whisper a échoué.",
            tache.emission_id,
        )

    return transcription


def traiter_tache(tache_id):
    """
    Exécute ponctuellement une tâche.

    Types :
    - TRANSCRIPTION : transcription puis tentative de résumé.
    - RESUME : génération indépendante du résumé.
    """

    tache = TacheTraitement.objects.select_related(
        "emission"
    ).get(pk=tache_id)

    if (
        tache.emission.validation_admin
        != Emission.ValidationAdmin.VALIDEE
    ):
        annuler_tache_non_validee(tache)
        return False

    try:
        if est_tache_transcription(tache):
            traiter_transcription(tache)

        elif (
            tache.type_tache
            == TacheTraitement.TypeTache.RESUME
        ):
            traiter_resume(tache)

        else:
            raise ValueError(
                f"Type de traitement non pris en charge : "
                f"{tache.type_tache}"
            )

        tache.statut = TacheTraitement.Statut.TERMINEE
        tache.date_fin = timezone.now()
        tache.message_erreur = ""

        tache.save(update_fields=[
            "statut",
            "date_fin",
            "message_erreur",
            "date_modification",
        ])

        if est_tache_transcription(tache):
            Emission.objects.filter(
                pk=tache.emission_id
            ).update(
                statut=Emission.Statut.TERMINEE
            )

        logger.info(
            "Tâche %s terminée pour l'émission %s.",
            tache.id,
            tache.emission_id,
        )

        return True

    except Exception as erreur:
        logger.exception(
            "Échec du traitement de la tâche %s.",
            tache.id,
        )

        tache.refresh_from_db()

        message = str(erreur)[:10000]

        if tache.tentatives < tache.max_tentatives:
            tache.statut = TacheTraitement.Statut.EN_ATTENTE
            tache.date_fin = None

            if est_tache_transcription(tache):
                Emission.objects.filter(
                    pk=tache.emission_id
                ).update(
                    statut=Emission.Statut.EN_ATTENTE
                )

        else:
            tache.statut = TacheTraitement.Statut.ERREUR
            tache.date_fin = timezone.now()

            if est_tache_transcription(tache):
                Emission.objects.filter(
                    pk=tache.emission_id
                ).update(
                    statut=Emission.Statut.ERREUR
                )

        tache.message_erreur = message

        tache.save(update_fields=[
            "statut",
            "date_fin",
            "message_erreur",
            "date_modification",
        ])

        return False
