import uuid

from django.db import models


class Chapitre(models.Model):

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )

    emission = models.ForeignKey(
        "emissions.Emission",
        on_delete=models.CASCADE,
        related_name="chapitres"
    )

    titre = models.CharField(
        max_length=255,
        verbose_name="Titre du chapitre"
    )

    resume = models.TextField(
        blank=True,
        verbose_name="Résumé du chapitre"
    )

    debut_ms = models.PositiveBigIntegerField(
        verbose_name="Début en millisecondes"
    )

    fin_ms = models.PositiveBigIntegerField(
        verbose_name="Fin en millisecondes"
    )

    ordre = models.PositiveIntegerField(
        verbose_name="Ordre du chapitre"
    )

    date_creation = models.DateTimeField(auto_now_add=True)
    date_modification = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "chapitres"
        ordering = ["ordre"]
        verbose_name = "Chapitre"
        verbose_name_plural = "Chapitres"
        constraints = [
            models.UniqueConstraint(
                fields=["emission", "ordre"],
                name="unique_ordre_chapitre_emission"
            )
        ]

    def __str__(self):
        return f"{self.titre} - {self.emission.titre}"


class Theme(models.Model):

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )

    emission = models.ForeignKey(
        "emissions.Emission",
        on_delete=models.CASCADE,
        related_name="themes"
    )

    nom = models.CharField(
        max_length=150,
        verbose_name="Nom du thème"
    )

    description = models.TextField(
        blank=True,
        verbose_name="Description"
    )

    debut_ms = models.PositiveBigIntegerField(
        null=True,
        blank=True
    )

    fin_ms = models.PositiveBigIntegerField(
        null=True,
        blank=True
    )

    date_creation = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "themes"
        ordering = ["nom"]
        verbose_name = "Thème"
        verbose_name_plural = "Thèmes"
        constraints = [
            models.UniqueConstraint(
                fields=["emission", "nom"],
                name="unique_theme_emission"
            )
        ]

    def __str__(self):
        return f"{self.nom} - {self.emission.titre}"


class PointEssentiel(models.Model):

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )

    emission = models.ForeignKey(
        "emissions.Emission",
        on_delete=models.CASCADE,
        related_name="points_essentiels"
    )

    titre = models.CharField(
        max_length=255,
        verbose_name="Titre du point essentiel"
    )

    description = models.TextField(
        verbose_name="Description du point essentiel"
    )

    debut_ms = models.PositiveBigIntegerField(
        verbose_name="Début en millisecondes"
    )

    fin_ms = models.PositiveBigIntegerField(
        verbose_name="Fin en millisecondes"
    )

    ordre = models.PositiveIntegerField(
        verbose_name="Ordre chronologique"
    )

    date_creation = models.DateTimeField(auto_now_add=True)
    date_modification = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "points_essentiels"
        ordering = ["ordre"]
        verbose_name = "Point essentiel"
        verbose_name_plural = "Points essentiels"
        constraints = [
            models.UniqueConstraint(
                fields=["emission", "ordre"],
                name="unique_ordre_point_essentiel_emission"
            )
        ]

    def __str__(self):
        return f"{self.titre} - {self.emission.titre}"