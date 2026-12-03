
from django.urls import path

from .views import (
    TranscriptionListView,
    TranscriptionDetailView,
    TranscriptionStatsView,
    RechercheTranscriptionView,
    ResumeListView,
    ChatEmissionView,
    obtenir_csrf,
)

urlpatterns = [
    path(
        "transcriptions/stats/",
        TranscriptionStatsView.as_view(),
        name="transcription-stats"
    ),
    path(
        "transcriptions/recherche/",
        RechercheTranscriptionView.as_view(),
        name="transcription-recherche"
    ),
    path(
        "emissions/<uuid:emission_id>/transcriptions/",
        TranscriptionListView.as_view(),
        name="transcription-list"
    ),
    path(
        "transcriptions/<uuid:id>/",
        TranscriptionDetailView.as_view(),
        name="transcription-detail"
    ),
        path(
        "resumes/",
        ResumeListView.as_view(),
        name="resume-list"
    ),
        path(
        "emissions/<uuid:emission_id>/chat/",
        ChatEmissionView.as_view(),
        name="emission-chat"
    ),
    path("csrf/", obtenir_csrf, name="csrf"),
]
