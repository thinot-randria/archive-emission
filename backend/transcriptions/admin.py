
from django.contrib import admin
from .models import Transcription, Segment


class SegmentInline(admin.TabularInline):
    model = Segment
    extra = 0


@admin.register(Transcription)
class TranscriptionAdmin(admin.ModelAdmin):
    list_display = (
        "emission",
        "langue",
        "moteur",
        "statut",
        "date_creation",
    )

    list_filter = ("statut", "langue", "moteur")
    search_fields = ("emission__titre",)
    inlines = [SegmentInline]


@admin.register(Segment)
class SegmentAdmin(admin.ModelAdmin):
    list_display = (
        "numero",
        "transcription",
        "debut_ms",
        "fin_ms",
        "locuteur",
    )

    search_fields = ("texte", "locuteur")
    list_filter = ("locuteur",)
