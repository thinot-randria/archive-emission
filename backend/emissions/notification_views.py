from django.contrib.auth.models import User
from django.shortcuts import get_object_or_404
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from authentication.permissions import IsAdministrateur

from .models import Emission, Notification


TITRE_VALIDATION = "Vidéo en attente de validation"


def message_validation(emission: Emission, auteur_nom: str | None = None):
    if auteur_nom:
        return (
            f"{auteur_nom} a importé la vidéo « {emission.titre} ». "
            "Elle est en attente de validation de l'administrateur."
        )

    return (
        f"La vidéo « {emission.titre} » a été importée "
        "et attend la validation de l'administrateur."
    )


def _notification_pour(admin, emission: Emission, auteur_nom: str | None = None):
    return Notification(
        destinataire=admin,
        type_notification=Notification.TypeNotification.NOUVELLE_EMISSION,
        titre=TITRE_VALIDATION,
        message=message_validation(emission, auteur_nom),
        emission=emission,
    )


def notifier_nouvelle_emission(emission: Emission, auteur):
    """
    Prévient chaque administrateur actif qu'une vidéo
    importée attend sa validation.
    """

    admins = User.objects.filter(is_superuser=True, is_active=True)
    auteur_nom = getattr(auteur, "username", None) or "Un archiviste"

    Notification.objects.bulk_create(
        [
            _notification_pour(admin, emission, auteur_nom)
            for admin in admins
        ]
    )


def assurer_notifications_en_attente(user):
    """
    Crée une notification pour chaque vidéo déjà importée
    qui attend encore la validation, si elle n'existe pas.
    """

    if not getattr(user, "is_superuser", False):
        return

    en_attente = list(
        Emission.objects.filter(
            validation_admin=Emission.ValidationAdmin.EN_ATTENTE,
        )
    )

    if not en_attente:
        return

    deja_notifiees = set(
        Notification.objects.filter(
            destinataire=user,
            emission_id__in=[emission.id for emission in en_attente],
        ).values_list("emission_id", flat=True)
    )

    manquantes = [
        _notification_pour(user, emission)
        for emission in en_attente
        if emission.id not in deja_notifiees
    ]

    if manquantes:
        Notification.objects.bulk_create(manquantes)

    a_preciser = Notification.objects.filter(
        destinataire=user,
        lue=False,
        emission__validation_admin=Emission.ValidationAdmin.EN_ATTENTE,
    ).select_related("emission")

    for notification in a_preciser:
        if "attente de validation" in notification.message:
            continue

        notification.titre = TITRE_VALIDATION
        notification.message = message_validation(notification.emission)
        notification.save(update_fields=["titre", "message"])


def clore_notifications_emission(emission: Emission):
    Notification.objects.filter(
        emission=emission,
        lue=False,
    ).update(lue=True)


def _serialiser(notification: Notification):
    return {
        "id": str(notification.id),
        "type": notification.type_notification,
        "titre": notification.titre,
        "message": notification.message,
        "lue": notification.lue,
        "date_creation": notification.date_creation,
        "emission_id": (
            str(notification.emission_id)
            if notification.emission_id
            else None
        ),
        "emission_titre": (
            notification.emission.titre
            if notification.emission_id
            else None
        ),
    }


class NotificationListView(APIView):
    permission_classes = [IsAuthenticated, IsAdministrateur]

    def get(self, request):
        assurer_notifications_en_attente(request.user)

        notifications = (
            Notification.objects
            .filter(destinataire=request.user)
            .select_related("emission")[:40]
        )

        non_lues = Notification.objects.filter(
            destinataire=request.user,
            lue=False,
        ).count()

        return Response({
            "non_lues": non_lues,
            "resultats": [_serialiser(item) for item in notifications],
        })


class NotificationLireView(APIView):
    permission_classes = [IsAuthenticated, IsAdministrateur]

    def post(self, request, notification_id):
        notification = get_object_or_404(
            Notification,
            pk=notification_id,
            destinataire=request.user,
        )

        if not notification.lue:
            notification.lue = True
            notification.save(update_fields=["lue"])

        return Response(_serialiser(notification))


class NotificationToutLireView(APIView):
    permission_classes = [IsAuthenticated, IsAdministrateur]

    def post(self, request):
        Notification.objects.filter(
            destinataire=request.user,
            lue=False,
        ).update(lue=True)

        return Response({"message": "Notifications marquées comme lues."})
