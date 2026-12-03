
from django.contrib import admin
from .models import RechercheSauvegardee


@admin.register(RechercheSauvegardee)
class RechercheSauvegardeeAdmin(admin.ModelAdmin):

    list_display = (
        "nom",
        "type_recherche",
        "date_creation",
    )

    list_filter = ("type_recherche", "date_creation")

    search_fields = ("nom", "requete")

    ordering = ("-date_creation",)
