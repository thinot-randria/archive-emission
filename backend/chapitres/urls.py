from django.urls import path

from .views import (
    ChapitresEmissionView,
    ThemesEmissionView,
    PointsEssentielsEmissionView,
)

urlpatterns = [
    # =========================
    # CHAPITRES
    # =========================
    path(
        "emissions/<uuid:emission_id>/chapitres/",
        ChapitresEmissionView.as_view(),
        name="chapitres-emission",
    ),
    path(
        "emissions/<uuid:emission_id>/chapitres/generer/",
        ChapitresEmissionView.as_view(),
        name="generer-chapitres-emission",
    ),

    # =========================
    # THEMES
    # =========================
    path(
        "emissions/<uuid:emission_id>/themes/",
        ThemesEmissionView.as_view(),
        name="themes-emission",
    ),
    path(
        "emissions/<uuid:emission_id>/themes/generer/",
        ThemesEmissionView.as_view(),
        name="generer-themes-emission",
    ),

    # =========================
    # POINTS ESSENTIELS
    # =========================
    path(
        "emissions/<uuid:emission_id>/points-essentiels/",
        PointsEssentielsEmissionView.as_view(),
        name="points-essentiels-emission",
    ),
    path(
        "emissions/<uuid:emission_id>/points-essentiels/generer/",
        PointsEssentielsEmissionView.as_view(),
        name="generer-points-essentiels-emission",
    ),
]