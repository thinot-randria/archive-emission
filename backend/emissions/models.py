
import uuid

from django.conf import settings
from django.db import models


class Emission(models.Model):

    class Statut(models.TextChoices):
        EN_ATTENTE = "en_attente", "En attente"
        EN_TRAITEMENT = "en_traitement", "En traitement"
        TERMINEE = "terminee", "Terminée"
        ERREUR = "erreur", "Erreur"

    class ValidationAdmin(models.TextChoices):
        EN_ATTENTE = "en_attente", "En attente de validation"
        VALIDEE = "validee", "Validée"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )

    titre = models.CharField(
        max_length=255,
        verbose_name="Titre"
    )

    description = models.TextField(
        blank=True,
        null=True,
        verbose_name="Description"
    )

    source = models.CharField(
        max_length=255,
        blank=True,
        verbose_name="Source ou chaîne"
    )

    date_diffusion = models.DateTimeField(
        blank=True,
        null=True,
        verbose_name="Date de diffusion"
    )

    duree_secondes = models.PositiveIntegerField(
        blank=True,
        null=True,
        verbose_name="Durée en secondes"
    )

    nom_fichier = models.CharField(
        max_length=255,
        verbose_name="Nom du fichier vidéo"
    )

    chemin_video = models.CharField(
        max_length=500,
        verbose_name="Chemin relatif de la vidéo"
    )

    chemin_miniature = models.CharField(
        max_length=500,
        blank=True,
        null=True,
        verbose_name="Chemin relatif de la miniature"
    )

    class Categorie(models.TextChoices):
        JOURNAL = "journal", "Journal"
        MAGAZINE = "magazine", "Magazine"
        DEBAT = "debat", "Débat"
        DOCUMENTAIRE = "documentaire", "Documentaire"
        CULTURE = "culture", "Culture"
        SPORT = "sport", "Sport"
        JEUNESSE = "jeunesse", "Jeunesse"
        DIVERTISSEMENT = "divertissement", "Divertissement"
        AUTRE = "autre", "Autre"

    categorie = models.CharField(
        max_length=30,
        choices=Categorie.choices,
        default=Categorie.AUTRE,
        verbose_name="Catégorie"
    )

    statut = models.CharField(
        max_length=20,
        choices=Statut.choices,
        default=Statut.EN_ATTENTE
    )

    validation_admin = models.CharField(
        max_length=20,
        choices=ValidationAdmin.choices,
        default=ValidationAdmin.EN_ATTENTE,
        verbose_name="Validation administrative"
    )

    date_validation = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="Date de validation"
    )

    validee_par = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="emissions_validees",
        verbose_name="Validée par"
    )

    date_creation = models.DateTimeField(
        auto_now_add=True
    )

    date_modification = models.DateTimeField(
        auto_now=True
    )

    class Meta:
        db_table = "emissions"
        ordering = ["-date_creation"]
        verbose_name = "Émission"
        verbose_name_plural = "Émissions"

    def __str__(self):
        return self.titre


class Notification(models.Model):
    """
    Alerte destinée à un administrateur.
    Créée lorsqu'un archiviste importe une émission.
    """

    class TypeNotification(models.TextChoices):
        NOUVELLE_EMISSION = "nouvelle_emission", "Nouvelle émission"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    destinataire = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )

    type_notification = models.CharField(
        max_length=40,
        choices=TypeNotification.choices,
        default=TypeNotification.NOUVELLE_EMISSION,
    )

    titre = models.CharField(max_length=180)

    message = models.TextField()

    emission = models.ForeignKey(
        Emission,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="notifications",
    )

    lue = models.BooleanField(default=False)

    date_creation = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "notifications"
        ordering = ["-date_creation"]
        verbose_name = "Notification"
        verbose_name_plural = "Notifications"

    def __str__(self):
        return self.titre
