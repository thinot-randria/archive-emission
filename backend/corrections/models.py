
import uuid

from django.db import models


class Correction(models.Model):

    class TypeCorrection(models.TextChoices):
        ORTHOGRAPHE = "orthographe", "Orthographe"
        GRAMMAIRE = "grammaire", "Grammaire"
        PONCTUATION = "ponctuation", "Ponctuation"
        LOCUTEUR = "locuteur", "Locuteur"
        AUTRE = "autre", "Autre"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )

    segment = models.ForeignKey(
        "transcriptions.Segment",
        on_delete=models.CASCADE,
        related_name="corrections"
    )

    texte_original = models.TextField(
        verbose_name="Texte original"
    )

    texte_corrige = models.TextField(
        verbose_name="Texte corrigé"
    )

    type_correction = models.CharField(
        max_length=20,
        choices=TypeCorrection.choices,
        default=TypeCorrection.AUTRE
    )

    motif = models.TextField(
        blank=True,
        verbose_name="Motif de la correction"
    )

    auteur = models.CharField(
        max_length=150,
        blank=True,
        verbose_name="Auteur de la correction"
    )

    date_creation = models.DateTimeField(
        auto_now_add=True
    )

    class Meta:
        db_table = "corrections"
        ordering = ["-date_creation"]
        verbose_name = "Correction"
        verbose_name_plural = "Corrections"

    def __str__(self):
        return f"Correction du segment {self.segment.numero}"
