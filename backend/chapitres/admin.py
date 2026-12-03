
from django.contrib import admin
from .models import Chapitre, Theme


@admin.register(Chapitre)
class ChapitreAdmin(admin.ModelAdmin):
    list_display = (
        "titre",
        "emission",
        "ordre",
        "debut_ms",
        "fin_ms",
    )

    list_filter = ("emission",)
    search_fields = ("titre", "resume", "emission__titre")
    ordering = ("emission", "ordre")


@admin.register(Theme)
class ThemeAdmin(admin.ModelAdmin):
    list_display = (
        "nom",
        "emission",
        "debut_ms",
        "fin_ms",
    )

    list_filter = ("emission",)
    search_fields = ("nom", "description", "emission__titre")
