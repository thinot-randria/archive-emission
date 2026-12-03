
from django.contrib import admin
from .models import Correction


@admin.register(Correction)
class CorrectionAdmin(admin.ModelAdmin):
    list_display = (
        "segment",
        "type_correction",
        "auteur",
        "date_creation",
    )

    list_filter = ("type_correction", "date_creation")
    search_fields = (
        "texte_original",
        "texte_corrige",
        "motif",
        "auteur",
    )

    ordering = ("-date_creation",)
