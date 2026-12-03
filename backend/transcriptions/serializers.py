
from rest_framework import serializers

from .models import Transcription, Segment, Resume


class SegmentSerializer(serializers.ModelSerializer):

    class Meta:
        model = Segment
        fields = [
            "id",
            "numero",
            "debut_ms",
            "fin_ms",
            "texte",
            "locuteur",
            "confiance",
        ]

        read_only_fields = fields


class ResumeSerializer(serializers.ModelSerializer):

    class Meta:
        model = Resume
        fields = [
            "id",
            "texte",
            "statut",
            "moteur",
            "modele",
            "message_erreur",
            "date_creation",
            "date_modification",
        ]

        read_only_fields = fields


class TranscriptionSerializer(serializers.ModelSerializer):

    segments = SegmentSerializer(many=True, read_only=True)
    resume = ResumeSerializer(
    read_only=True,
    allow_null=True
)

    class Meta:
        model = Transcription
        fields = [
            "id",
            "emission",
            "langue",
            "moteur",
            "version_moteur",
            "statut",
            "date_creation",
            "date_modification",
            "segments",
            "resume",
        ]

        read_only_fields = fields
