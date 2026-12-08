
from django.contrib import admin
from .models import Emission, Notification


@admin.register(Emission)
class EmissionAdmin(admin.ModelAdmin):
    list_display = (
        "titre",
        "categorie",
        "source",
        "date_diffusion",
        "statut",
        "validation_admin",
        "date_creation",
    )

    list_filter = ("categorie", "statut", "validation_admin", "source")
    search_fields = ("titre", "description", "source")
    ordering = ("-date_creation",)


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = (
        "titre",
        "destinataire",
        "lue",
        "date_creation",
    )
    list_filter = ("lue", "type_notification")
    search_fields = ("titre", "message")
