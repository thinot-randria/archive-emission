
from django.http import JsonResponse
from django.views.decorators.csrf import ensure_csrf_cookie

from rest_framework import generics
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.pagination import PageNumberPagination

from authentication.permissions import IsAuthenticatedUser

from .models import Transcription, Segment, Resume
from .serializers import TranscriptionSerializer
from emissions.serializers import EmissionSerializer
from .chat_service import repondre_chat


# ============================================================
# CSRF
# ============================================================

@ensure_csrf_cookie
def obtenir_csrf(request):
    return JsonResponse({"detail": "Cookie CSRF initialisé."})


# ============================================================
# LISTE DES TRANSCRIPTIONS D'UNE ÉMISSION
# ============================================================

class TranscriptionListView(generics.ListAPIView):

    serializer_class = TranscriptionSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        emission_id = self.kwargs["emission_id"]

        return (
            Transcription.objects
            .filter(emission_id=emission_id)
            .prefetch_related("segments", "resume")
        )


# ============================================================
# LISTE DES RÉSUMÉS IA
# ============================================================

class ResumeListView(generics.ListAPIView):
    """
    Retourne les résumés IA terminés avec leurs émissions associées.
    """

    permission_classes = [AllowAny]

    def get_queryset(self):
        return (
            Resume.objects
            .filter(
                statut=Resume.Statut.TERMINE,
                transcription__statut=Transcription.Statut.TERMINEE,
            )
            .select_related(
                "transcription",
                "transcription__emission",
            )
            .order_by("-date_creation")
        )

    def list(self, request, *args, **kwargs):
        queryset = self.get_queryset()

        paginator = PageNumberPagination()
        paginator.page_size = 10
        paginator.page_size_query_param = "page_size"
        paginator.max_page_size = 50

        page = paginator.paginate_queryset(
            queryset,
            request,
            view=self
        )

        resultats = []

        for resume in page:
            emission = resume.transcription.emission

            resultats.append({
                "id": str(resume.id),
                "texte": resume.texte,
                "statut": resume.statut,
                "moteur": resume.moteur,
                "modele": resume.modele,
                "date_creation": resume.date_creation,
                "date_modification": resume.date_modification,
                "transcription_id": str(resume.transcription.id),
                "emission": EmissionSerializer(
                    emission,
                    context={"request": request}
                ).data,
            })

        return paginator.get_paginated_response(resultats)


# ============================================================
# DÉTAIL D'UNE TRANSCRIPTION
# ============================================================

class TranscriptionDetailView(generics.RetrieveAPIView):
    """
    Affiche une transcription et ses segments.
    """

    queryset = Transcription.objects.prefetch_related("segments")
    serializer_class = TranscriptionSerializer
    permission_classes = [AllowAny]
    lookup_field = "id"


# ============================================================
# STATISTIQUES DES TRANSCRIPTIONS
# ============================================================

class TranscriptionStatsView(APIView):
    """
    Retourne les statistiques globales des transcriptions.
    """

    permission_classes = [AllowAny]

    def get(self, request):
        return Response({
            "total": Transcription.objects.count(),

            "terminees": Transcription.objects.filter(
                statut=Transcription.Statut.TERMINEE
            ).count(),

            "en_cours": Transcription.objects.filter(
                statut=Transcription.Statut.EN_COURS
            ).count(),

            "en_attente": Transcription.objects.filter(
                statut=Transcription.Statut.EN_ATTENTE
            ).count(),

            "erreurs": Transcription.objects.filter(
                statut=Transcription.Statut.ERREUR
            ).count(),
        })


# ============================================================
# PAGINATION DE LA RECHERCHE
# ============================================================

class RechercheTranscriptionPagination(PageNumberPagination):

    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


# ============================================================
# RECHERCHE DANS LES TRANSCRIPTIONS
# ============================================================

class RechercheTranscriptionView(APIView):
    """
    Recherche un mot ou une expression dans les segments transcrits.
    """

    permission_classes = [AllowAny]
    pagination_class = RechercheTranscriptionPagination

    def get(self, request):

        terme = request.query_params.get("q", "").strip()

        if len(terme) < 2:
            return Response(
                {
                    "detail": (
                        "Saisissez au moins 2 caractères pour rechercher."
                    )
                },
                status=400
            )

        segments = (
            Segment.objects
            .filter(
                transcription__statut=Transcription.Statut.TERMINEE,
                texte__icontains=terme,
            )
            .select_related(
                "transcription",
                "transcription__emission"
            )
            .order_by(
                "transcription__emission__titre",
                "debut_ms"
            )
        )

        paginator = self.pagination_class()

        page = paginator.paginate_queryset(
            segments,
            request,
            view=self
        )

        resultats = []

        for segment in page:
            emission = segment.transcription.emission

            emission_data = EmissionSerializer(
                emission,
                context={"request": request}
            ).data

            resultats.append({
                "segment_id": str(segment.id),
                "texte": segment.texte,
                "debut_ms": segment.debut_ms,
                "fin_ms": segment.fin_ms,
                "locuteur": segment.locuteur,
                "emission": emission_data,
            })

        return paginator.get_paginated_response(resultats)


# ============================================================
# CHAT IA D'UNE ÉMISSION
# ============================================================

class ChatEmissionView(APIView):
    """
    Chat IA basé sur la transcription d'une émission.

    Accessible uniquement aux utilisateurs connectés :
    Administrateur, Archiviste et Utilisateur.
    """

    permission_classes = [IsAuthenticatedUser]

    def post(self, request, emission_id):

        messages = request.data.get("messages")

        # ----------------------------------------------------
        # Vérification des messages
        # ----------------------------------------------------

        if not isinstance(messages, list) or not messages:
            return Response(
                {"error": "Une conversation est nécessaire."},
                status=400
            )

        # Limiter l'historique envoyé à l'IA

        if len(messages) > 20:
            return Response(
                {"error": "L'historique de conversation est trop long."},
                status=400
            )

        # ----------------------------------------------------
        # Vérifier que le dernier message vient de l'utilisateur
        # ----------------------------------------------------

        dernier_message = messages[-1]

        if (
            not isinstance(dernier_message, dict)
            or dernier_message.get("role") != "user"
        ):
            return Response(
                {
                    "error": (
                        "Le dernier message doit être "
                        "un message utilisateur."
                    )
                },
                status=400
            )

        # ----------------------------------------------------
        # Vérifier l'émission et sa transcription terminée
        # ----------------------------------------------------

        transcription = (
            Transcription.objects
            .filter(
                emission_id=emission_id,
                statut=Transcription.Statut.TERMINEE
            )
            .select_related("emission")
            .prefetch_related("segments")
            .first()
        )

        if transcription is None:
            return Response(
                {
                    "error": (
                        "Cette émission ne possède pas de transcription "
                        "terminée exploitable."
                    )
                },
                status=404
            )

        # ----------------------------------------------------
        # Générer la réponse conversationnelle
        # ----------------------------------------------------

        try:
            reponse = repondre_chat(
                transcription=transcription,
                messages=messages
            )

        except ValueError as erreur:
            return Response(
                {"error": str(erreur)},
                status=400
            )

        except RuntimeError as erreur:
            print("\n========== ERREUR CHAT IA ==========")
            print("Erreur :", repr(erreur))
            print("Cause :", repr(erreur.__cause__))
            print("====================================\n")

            return Response(
                {"error": str(erreur)},
                status=502
            )
        # ----------------------------------------------------
        # Retourner la réponse
        # ----------------------------------------------------

        return Response(
            {
                "reply": reponse,
                "emission_id": str(emission_id),
            },
            status=200
        )
