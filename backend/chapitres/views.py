
import logging

from rest_framework.views import APIView
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status

from authentication.permissions import IsArchivisteOrAdministrateur

from emissions.models import Emission
from transcriptions.models import Transcription

from .models import Chapitre, Theme, PointEssentiel
from .services import (
    generer_chapitres,
    generer_themes,
    generer_points_essentiels,
)

logger = logging.getLogger(__name__)


# ============================================================
# API DES CHAPITRES D'UNE EMISSION
# ============================================================

class ChapitresEmissionView(APIView):
    """
    GET  : récupérer les chapitres d'une émission.
    POST : générer les chapitres automatiquement via Groq.

    Consultation accessible à tous.
    Génération réservée à l'archiviste et à l'administrateur.
    """

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsArchivisteOrAdministrateur()]

        return [AllowAny()]

    def get_emission(self, emission_id):
        return Emission.objects.filter(pk=emission_id).first()

    def get(self, request, emission_id):

        emission = self.get_emission(emission_id)

        if emission is None:
            return Response(
                {"detail": "Émission introuvable."},
                status=status.HTTP_404_NOT_FOUND,
            )

        chapitres = (
            Chapitre.objects
            .filter(emission=emission)
            .order_by("ordre")
            )

        resultats = [
            {
                "id": str(chapitre.id),
                "emission_id": str(emission.id),
                "titre": chapitre.titre,
                "resume": chapitre.resume,
                "debut_ms": chapitre.debut_ms,
                "fin_ms": chapitre.fin_ms,
                "ordre": chapitre.ordre,
            }
            for chapitre in chapitres
        ]

        return Response(
            {
                "emission_id": str(emission.id),
                "total": len(resultats),
                "chapitres": resultats,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request, emission_id):

        emission = self.get_emission(emission_id)

        if emission is None:
            return Response(
                {"detail": "Émission introuvable."},
                status=status.HTTP_404_NOT_FOUND,
            )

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
            return Response(
                {
                    "detail": (
                        "Cette émission ne possède pas encore "
                        "de transcription terminée."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not transcription.segments.exists():
            return Response(
                {
                    "detail": (
                        "La transcription est terminée, mais "
                        "elle ne contient aucun segment exploitable."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:

            chapitres = generer_chapitres(transcription)

            resultats = [
                {
                    "id": str(chapitre.id),
                    "emission_id": str(emission.id),
                    "titre": chapitre.titre,
                    "resume": chapitre.resume,
                    "debut_ms": chapitre.debut_ms,
                    "fin_ms": chapitre.fin_ms,
                    "ordre": chapitre.ordre,
                }
                for chapitre in chapitres
            ]

            return Response(
                {
                    "message": "Chapitres générés avec succès.",
                    "emission_id": str(emission.id),
                    "total": len(resultats),
                    "chapitres": resultats,
                },
                status=status.HTTP_200_OK,
            )

        except Exception as erreur:

            logger.exception(
                "Erreur de génération des chapitres pour l'émission %s",
                emission_id,
            )

            return Response(
                {
                    "detail": "La génération des chapitres a échoué.",
                    "erreur": str(erreur),
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


# ============================================================
# API DES THEMES D'UNE EMISSION
# ============================================================

class ThemesEmissionView(APIView):
    """
    GET  : récupérer les thèmes d'une émission.
    POST : générer automatiquement les thèmes via Groq.

    Consultation accessible à tous.
    Génération réservée à l'archiviste et à l'administrateur.
    """

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsArchivisteOrAdministrateur()]

        return [AllowAny()]

    def get_emission(self, emission_id):
        return Emission.objects.filter(pk=emission_id).first()

    def get(self, request, emission_id):

        emission = self.get_emission(emission_id)

        if emission is None:
            return Response(
                {"detail": "Émission introuvable."},
                status=status.HTTP_404_NOT_FOUND,
            )

        themes = (
            Theme.objects
            .filter(emission=emission)
            .order_by("nom")
            )

        resultats = [
            {
                "id": str(theme.id),
                "emission_id": str(emission.id),
                "nom": theme.nom,
                "description": theme.description,
                "debut_ms": theme.debut_ms,
                "fin_ms": theme.fin_ms,
            }
            for theme in themes
        ]

        return Response(
            {
                "emission_id": str(emission.id),
                "total": len(resultats),
                "themes": resultats,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request, emission_id):

        emission = self.get_emission(emission_id)

        if emission is None:
            return Response(
                {"detail": "Émission introuvable."},
                status=status.HTTP_404_NOT_FOUND,
            )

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
            return Response(
                {
                    "detail": (
                        "Cette émission ne possède pas encore "
                        "de transcription terminée."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not transcription.segments.exists():
            return Response(
                {
                    "detail": (
                        "La transcription est terminée, mais "
                        "elle ne contient aucun segment exploitable."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:

            themes = generer_themes(transcription)

            resultats = [
                {
                    "id": str(theme.id),
                    "emission_id": str(emission.id),
                    "nom": theme.nom,
                    "description": theme.description,
                    "debut_ms": theme.debut_ms,
                    "fin_ms": theme.fin_ms,
                }
                for theme in themes
            ]

            return Response(
                {
                    "message": "Thèmes générés avec succès.",
                    "emission_id": str(emission.id),
                    "total": len(resultats),
                    "themes": resultats,
                },
                status=status.HTTP_200_OK,
            )

        except Exception as erreur:

            logger.exception(
                "Erreur de génération des thèmes pour l'émission %s",
                emission_id,
            )

            return Response(
                {
                    "detail": "La génération des thèmes a échoué.",
                    "erreur": str(erreur),
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


# ============================================================
# API DES POINTS ESSENTIELS D'UNE EMISSION
# ============================================================

class PointsEssentielsEmissionView(APIView):
    """
    GET  : récupérer les points essentiels d'une émission.
    POST : générer automatiquement les points essentiels via Groq.

    Consultation accessible à tous.
    Génération réservée à l'archiviste et à l'administrateur.
    """

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsArchivisteOrAdministrateur()]

        return [AllowAny()]

    def get_emission(self, emission_id):
        return Emission.objects.filter(pk=emission_id).first()

    def get(self, request, emission_id):

        emission = self.get_emission(emission_id)

        if emission is None:
            return Response(
                {"detail": "Émission introuvable."},
                status=status.HTTP_404_NOT_FOUND,
            )

        points = (
            PointEssentiel.objects
            .filter(emission=emission)
            .order_by("ordre")
            )

        resultats = [
            {
                "id": str(point.id),
                "emission_id": str(emission.id),
                "titre": point.titre,
                "description": point.description,
                "debut_ms": point.debut_ms,
                "fin_ms": point.fin_ms,
                "ordre": point.ordre,
            }
            for point in points
        ]

        return Response(
            {
                "emission_id": str(emission.id),
                "total": len(resultats),
                "points_essentiels": resultats,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request, emission_id):

        emission = self.get_emission(emission_id)

        if emission is None:
            return Response(
                {"detail": "Émission introuvable."},
                status=status.HTTP_404_NOT_FOUND,
            )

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
            return Response(
                {
                    "detail": (
                        "Cette émission ne possède pas encore "
                        "de transcription terminée."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not transcription.segments.exists():
            return Response(
                {
                    "detail": (
                        "La transcription est terminée, mais "
                        "elle ne contient aucun segment exploitable."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:

            points = generer_points_essentiels(transcription)

            resultats = [
                {
                    "id": str(point.id),
                    "emission_id": str(emission.id),
                    "titre": point.titre,
                    "description": point.description,
                    "debut_ms": point.debut_ms,
                    "fin_ms": point.fin_ms,
                    "ordre": point.ordre,
                }
                for point in points
            ]

            return Response(
                {
                    "message": "Points essentiels générés avec succès.",
                    "emission_id": str(emission.id),
                    "total": len(resultats),
                    "points_essentiels": resultats,
                },
                status=status.HTTP_200_OK,
            )

        except Exception as erreur:

            logger.exception(
                "Erreur de génération des points essentiels "
                "pour l'émission %s",
                emission_id,
            )

            return Response(
                {
                    "detail": (
                        "La génération des points essentiels a échoué."
                    ),
                    "erreur": str(erreur),
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
