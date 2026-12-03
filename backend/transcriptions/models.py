
import uuid

from django.db import models


class Transcription(models.Model):

    class Statut(models.TextChoices):
        EN_ATTENTE = "en_attente", "En attente"
        EN_COURS = "en_cours", "En cours"
        TERMINEE = "terminee", "Terminée"
        ERREUR = "erreur", "Erreur"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )

    emission = models.ForeignKey(
        "emissions.Emission",
        on_delete=models.CASCADE,
        related_name="transcriptions"
    )

    langue = models.CharField(
        max_length=50,
        default="fr",
        verbose_name="Langue"
    )

    moteur = models.CharField(
        max_length=100,
        blank=True,
        verbose_name="Moteur de transcription"
    )

    version_moteur = models.CharField(
        max_length=100,
        blank=True
    )

    statut = models.CharField(
        max_length=20,
        choices=Statut.choices,
        default=Statut.EN_ATTENTE
    )

    date_creation = models.DateTimeField(auto_now_add=True)
    date_modification = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "transcriptions"
        ordering = ["-date_creation"]
        verbose_name = "Transcription"
        verbose_name_plural = "Transcriptions"

    def __str__(self):
        return f"Transcription - {self.emission.titre}"


class Segment(models.Model):

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )

    transcription = models.ForeignKey(
        Transcription,
        on_delete=models.CASCADE,
        related_name="segments"
    )

    numero = models.PositiveIntegerField(
        verbose_name="Numéro du segment"
    )

    debut_ms = models.PositiveBigIntegerField(
        verbose_name="Début en millisecondes"
    )

    fin_ms = models.PositiveBigIntegerField(
        verbose_name="Fin en millisecondes"
    )

    texte = models.TextField(
        verbose_name="Texte transcrit"
    )

    locuteur = models.CharField(
        max_length=150,
        blank=True,
        verbose_name="Locuteur"
    )

    confiance = models.FloatField(
        null=True,
        blank=True,
        verbose_name="Niveau de confiance"
    )

    date_creation = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "segments_transcription"
        ordering = ["numero"]
        verbose_name = "Segment"
        verbose_name_plural = "Segments"
        constraints = [
            models.UniqueConstraint(
                fields=["transcription", "numero"],
                name="unique_numero_segment_transcription"
            )
        ]

    def __str__(self):
        return f"Segment {self.numero} - {self.transcription.emission.titre}"


class Resume(models.Model):

    class Statut(models.TextChoices):
        EN_ATTENTE = "en_attente", "En attente"
        EN_COURS = "en_cours", "En cours"
        TERMINE = "termine", "Terminé"
        ERREUR = "erreur", "Erreur"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )

    transcription = models.OneToOneField(
        Transcription,
        on_delete=models.CASCADE,
        related_name="resume"
    )

    texte = models.TextField(
        blank=True,
        verbose_name="Résumé"
    )

    statut = models.CharField(
        max_length=20,
        choices=Statut.choices,
        default=Statut.EN_ATTENTE
    )

    moteur = models.CharField(
        max_length=100,
        default="Ollama"
    )

    modele = models.CharField(
        max_length=100,
        default="qwen3:4b"
    )

    message_erreur = models.TextField(
        blank=True
    )

    date_creation = models.DateTimeField(auto_now_add=True)
    date_modification = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "resumes_transcription"
        ordering = ["-date_creation"]
        verbose_name = "Résumé"
        verbose_name_plural = "Résumés"

    def __str__(self):
        return f"Résumé - {self.transcription.emission.titre}"
