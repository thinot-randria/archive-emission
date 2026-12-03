
from django.contrib import admin
from .models import Emission


@admin.register(Emission)
class EmissionAdmin(admin.ModelAdmin):
    list_display = (
        "titre",
        "source",
        "date_diffusion",
        "statut",
        "date_creation",
    )

    list_filter = ("statut", "source")
    search_fields = ("titre", "description", "source")
    ordering = ("-date_creation",)
