
from pathlib import Path

from django.conf import settings
from rest_framework import serializers

from .models import Emission
from etapes.models import TacheTraitement


class EmissionSerializer(serializers.ModelSerializer):
    url_miniature = serializers.SerializerMethodField()
    url_video = serializers.SerializerMethodField()
    tache_transcription = serializers.SerializerMethodField()
    validee_par_nom = serializers.SerializerMethodField()

    class Meta:
        model = Emission
        fields = [
            "id",
            "titre",
            "description",
            "source",
            "date_diffusion",
            "duree_secondes",
            "nom_fichier",
            "chemin_video",
            "chemin_miniature",
            "categorie",
            "url_miniature",
            "url_video",
            "statut",
            "validation_admin",
            "date_validation",
            "validee_par_nom",
            "tache_transcription",
            "date_creation",
            "date_modification",
        ]

        read_only_fields = [
            "id",
            "date_creation",
            "date_modification",
            "chemin_miniature",
            "url_miniature",
            "url_video",
            "validation_admin",
            "date_validation",
            "validee_par_nom",
            "tache_transcription",
        ]

    def get_url_miniature(self, obj):
        if not obj.chemin_miniature:
            return None

        url = f"{settings.MEDIA_URL}{obj.chemin_miniature}"
        request = self.context.get("request")

        if request:
            return request.build_absolute_uri(url)

        return url

    def get_url_video(self, obj):
        if not obj.chemin_video:
            return None

        url = f"{settings.MEDIA_URL}{obj.chemin_video}"
        request = self.context.get("request")

        if request:
            return request.build_absolute_uri(url)

        return url

    def get_validee_par_nom(self, obj):
        if obj.validee_par:
            return obj.validee_par.username

        return None

    def get_tache_transcription(self, obj):
        tache = (
            TacheTraitement.objects
            .filter(
                emission=obj,
                type_tache=TacheTraitement.TypeTache.TRANSCRIPTION,
            )
            .order_by("-date_creation")
            .first()
        )

        if not tache:
            return None

        return {
            "id": str(tache.id),
            "statut": tache.statut,
            "tentatives": tache.tentatives,
            "max_tentatives": tache.max_tentatives,
            "message_erreur": tache.message_erreur,
            "date_creation": tache.date_creation,
            "date_debut": tache.date_debut,
            "date_fin": tache.date_fin,
        }


class EmissionImportSerializer(serializers.Serializer):
    titre = serializers.CharField(max_length=255)

    description = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
    )

    source = serializers.CharField(
        required=False,
        allow_blank=True,
    )

    categorie = serializers.ChoiceField(
        choices=Emission.Categorie.choices,
        required=False,
        default=Emission.Categorie.AUTRE,
    )

    date_diffusion = serializers.DateTimeField(
        required=False,
        allow_null=True,
    )

    fichier = serializers.FileField(write_only=True)

    def validate_fichier(self, fichier):
        extension = Path(fichier.name).suffix.lower()

        formats_autorises = {
            ".mp4",
            ".mkv",
            ".avi",
            ".mov",
            ".webm",
        }

        if extension not in formats_autorises:
            raise serializers.ValidationError(
                "Format non autorisé. Formats acceptés : MP4, MKV, AVI, MOV et WEBM."
            )

        if fichier.size <= 0:
            raise serializers.ValidationError(
                "Le fichier vidéo est vide."
            )

        taille_maximale = 5 * 1024 * 1024 * 1024

        if fichier.size > taille_maximale:
            raise serializers.ValidationError(
                "La taille maximale autorisée est de 5 Go."
            )

        return fichier
