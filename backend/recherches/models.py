
import uuid

from django.db import models


class RechercheSauvegardee(models.Model):

    class TypeRecherche(models.TextChoices):
        TEXTE = "texte", "Recherche textuelle"
        SEMANTIQUE = "semantique", "Recherche sémantique"
        MIXTE = "mixte", "Recherche mixte"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )

    nom = models.CharField(
        max_length=150,
        verbose_name="Nom de la recherche"
    )

    requete = models.TextField(
        verbose_name="Requête de recherche"
    )

    type_recherche = models.CharField(
        max_length=20,
        choices=TypeRecherche.choices,
        default=TypeRecherche.TEXTE
    )

    filtres = models.JSONField(
        default=dict,
        blank=True,
        verbose_name="Filtres de recherche"
    )

    date_creation = models.DateTimeField(
        auto_now_add=True
    )

    date_modification = models.DateTimeField(
        auto_now=True
    )

    class Meta:
        db_table = "recherches_sauvegardees"
        ordering = ["-date_creation"]
        verbose_name = "Recherche sauvegardée"
        verbose_name_plural = "Recherches sauvegardées"

    def __str__(self):
        return self.nom
