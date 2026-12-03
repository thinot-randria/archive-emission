from rest_framework.permissions import BasePermission


GROUPE_ARCHIVISTE = "Archivistes"


def est_administrateur(user):
    return bool(
        user
        and user.is_authenticated
        and user.is_superuser
    )


def est_archiviste(user):
    if not user or not user.is_authenticated:
        return False

    if user.is_superuser:
        return True

    return user.groups.filter(
        name=GROUPE_ARCHIVISTE
    ).exists()


def obtenir_role(user):
    if not user or not user.is_authenticated:
        return "anonyme"

    if user.is_superuser:
        return "administrateur"

    if user.groups.filter(
        name=GROUPE_ARCHIVISTE
    ).exists():
        return "archiviste"

    return "utilisateur"


class IsAdministrateur(BasePermission):
    """
    Accès réservé à l'administrateur.
    """

    message = "Cette action est réservée à l'administrateur."

    def has_permission(self, request, view):
        return est_administrateur(request.user)


class IsArchivisteOrAdministrateur(BasePermission):
    """
    Autorise l'administrateur et l'archiviste.
    """

    message = "Cette action est réservée à l'archiviste ou à l'administrateur."

    def has_permission(self, request, view):
        return est_archiviste(request.user)


class IsAuthenticatedUser(BasePermission):
    """
    Autorise uniquement les utilisateurs connectés.
    """

    message = "Vous devez être connecté pour effectuer cette action."

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
        )