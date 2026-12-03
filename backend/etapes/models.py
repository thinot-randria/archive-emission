
import uuid

from django.db import models
from django.db.models import Q


class TacheTraitement(models.Model):

    class TypeTache(models.TextChoices):
        TRANSCRIPTION = "transcription", "Transcription"
        RESUME = "resume", "Génération du résumé IA"
        ANALYSE = "analyse", "Analyse"
        CHAPITRES = "chapitres", "Génération des chapitres"
        THEMES = "themes", "Extraction des thèmes"

    class Statut(models.TextChoices):
        EN_ATTENTE = "en_attente", "En attente"
        EN_COURS = "en_cours", "En cours"
        TERMINEE = "terminee", "Terminée"
        ERREUR = "erreur", "Erreur"
        ANNULEE = "annulee", "Annulée"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )

    emission = models.ForeignKey(
        "emissions.Emission",
        on_delete=models.CASCADE,
        related_name="taches_traitement"
    )

    type_tache = models.CharField(
        max_length=30,
        choices=TypeTache.choices
    )

    statut = models.CharField(
        max_length=20,
        choices=Statut.choices,
        default=Statut.EN_ATTENTE
    )

    tentatives = models.PositiveIntegerField(
        default=0
    )

    max_tentatives = models.PositiveIntegerField(
        default=3
    )

    date_creation = models.DateTimeField(
        auto_now_add=True
    )

    date_debut = models.DateTimeField(
        null=True,
        blank=True
    )

    date_fin = models.DateTimeField(
        null=True,
        blank=True
    )

    date_modification = models.DateTimeField(
        auto_now=True
    )

    message_erreur = models.TextField(
        blank=True,
        default=""
    )

    class Meta:
        db_table = "taches_traitement"
        ordering = ["date_creation"]

        verbose_name = "Tâche de traitement"
        verbose_name_plural = "Tâches de traitement"

        constraints = [
            models.UniqueConstraint(
                fields=["emission", "type_tache"],
                condition=Q(
                    statut__in=["en_attente", "en_cours"]
                ),
                name="unique_tache_active_emission_type"
            )
        ]

        indexes = [
            models.Index(
                fields=["statut", "date_creation"],
                name="idx_tache_statut_date"
            ),
            models.Index(
                fields=["emission", "type_tache"],
                name="idx_tache_emission_type"
            )
        ]

    def __str__(self):
        return f"{self.get_type_tache_display()} - {self.emission.titre}"
