
import json

from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User, Group
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.http import JsonResponse
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

from rest_framework.views import APIView

from .permissions import (
    IsAdministrateur,
    obtenir_role,
    GROUPE_ARCHIVISTE,
)


# ============================================================
# CSRF
# ============================================================

@require_GET
@ensure_csrf_cookie
def csrf_token(request):
    return JsonResponse({
        "message": "CSRF cookie set"
    })


# ============================================================
# CONNEXION
# ============================================================

@require_POST
def login_view(request):

    try:
        data = json.loads(request.body)

        username = data.get("username", "")
        password = data.get("password", "")

    except (json.JSONDecodeError, AttributeError):
        return JsonResponse(
            {"error": "Données invalides."},
            status=400,
        )

    user = authenticate(
        request,
        username=username,
        password=password,
    )

    if user is None:
        return JsonResponse(
            {"error": "Nom d'utilisateur ou mot de passe incorrect."},
            status=401,
        )

    login(request, user)

    return JsonResponse({
        "message": "Connexion réussie.",
        "user": {
            "id": user.id,
            "username": user.username,
            "is_superuser": user.is_superuser,
            "role": obtenir_role(user),
        },
    })


# ============================================================
# DÉCONNEXION
# ============================================================

@require_POST
def logout_view(request):

    logout(request)

    return JsonResponse({
        "message": "Déconnexion réussie."
    })


# ============================================================
# UTILISATEUR CONNECTÉ
# ============================================================

@require_GET
def me_view(request):

    if not request.user.is_authenticated:
        return JsonResponse(
            {"authenticated": False},
            status=401,
        )

    user = request.user

    return JsonResponse({
        "authenticated": True,
        "user": {
            "id": user.id,
            "username": user.username,
            "is_superuser": user.is_superuser,
            "role": obtenir_role(user),
        },
    })


# ============================================================
# HELPERS : GESTION DES RÔLES
# ============================================================

def obtenir_groupe_archiviste():

    groupe, _ = Group.objects.get_or_create(
        name=GROUPE_ARCHIVISTE
    )

    return groupe


def attribuer_role(user, role):

    groupe_archiviste = obtenir_groupe_archiviste()

    # Un administrateur Django conserve son rôle.
    if user.is_superuser:
        return

    if role == "archiviste":
        user.groups.add(groupe_archiviste)

    elif role == "utilisateur":
        user.groups.remove(groupe_archiviste)


def serialiser_utilisateur(user):

    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "role": obtenir_role(user),
        "is_active": user.is_active,
        "date_joined": user.date_joined.isoformat(),
        "last_login": (
            user.last_login.isoformat()
            if user.last_login
            else None
        ),
    }


# ============================================================
# HELPER : VALIDATION DE L'EMAIL
# ============================================================

def valider_email_unique(email, utilisateur_exclu=None):

    email = email.strip().lower()

    # L'adresse e-mail est obligatoire.
    if not email:
        return (
            False,
            "L'adresse e-mail est obligatoire.",
            email,
        )

    # Vérification du format.
    try:
        validate_email(email)

    except ValidationError:
        return (
            False,
            "Veuillez saisir une adresse e-mail valide.",
            email,
        )

    # Recherche d'un e-mail déjà utilisé par un autre compte.
    utilisateurs = User.objects.filter(
        email__iexact=email
    )

    # Lors d'une modification, on exclut le compte lui-même.
    if utilisateur_exclu is not None:
        utilisateurs = utilisateurs.exclude(
            pk=utilisateur_exclu.pk
        )

    if utilisateurs.exists():
        return (
            False,
            "Cette adresse e-mail est déjà utilisée par un autre compte.",
            email,
        )

    return (
        True,
        None,
        email,
    )


# ============================================================
# API : LISTE ET CRÉATION DES UTILISATEURS
# GET  : liste des comptes
# POST : création d'un compte
# ============================================================

class GestionUtilisateursView(APIView):

    permission_classes = [IsAdministrateur]

    def get(self, request):

        utilisateurs = User.objects.all().order_by(
            "-date_joined"
        )

        resultats = [
            serialiser_utilisateur(user)
            for user in utilisateurs
        ]

        return JsonResponse({
            "total": len(resultats),
            "utilisateurs": resultats,
        })

    def post(self, request):

        username = request.data.get(
            "username", ""
        ).strip()

        email = request.data.get(
            "email", ""
        ).strip().lower()

        password = request.data.get(
            "password", ""
        )

        role = request.data.get(
            "role", "utilisateur"
        )

        # ----------------------------------------------------
        # VALIDATION DU NOM D'UTILISATEUR
        # ----------------------------------------------------

        if not username:
            return JsonResponse(
                {
                    "detail": (
                        "Le nom d'utilisateur est obligatoire."
                    )
                },
                status=400,
            )

        if User.objects.filter(
            username__iexact=username
        ).exists():

            return JsonResponse(
                {
                    "detail": (
                        "Ce nom d'utilisateur existe déjà."
                    )
                },
                status=400,
            )

        # ----------------------------------------------------
        # VALIDATION DE L'EMAIL
        # ----------------------------------------------------

        email_valide, erreur_email, email = (
            valider_email_unique(email)
        )

        if not email_valide:
            return JsonResponse(
                {
                    "detail": erreur_email,
                    "field": "email",
                },
                status=400,
            )

        # ----------------------------------------------------
        # VALIDATION DU RÔLE
        # ----------------------------------------------------

        if role not in [
            "archiviste",
            "utilisateur",
        ]:

            return JsonResponse(
                {
                    "detail": (
                        "Rôle invalide. "
                        "Choisissez archiviste ou utilisateur."
                    )
                },
                status=400,
            )

        # ----------------------------------------------------
        # VALIDATION DU MOT DE PASSE
        # ----------------------------------------------------

        if not password:
            return JsonResponse(
                {
                    "detail": (
                        "Le mot de passe est obligatoire."
                    )
                },
                status=400,
            )

        try:
            validate_password(password)

        except ValidationError as erreur:
            return JsonResponse(
                {
                    "detail": list(erreur.messages)
                },
                status=400,
            )

        # ----------------------------------------------------
        # CRÉATION DU COMPTE
        # ----------------------------------------------------

        user = User(
            username=username,
            email=email,
            is_active=True,
        )

        user.set_password(password)
        user.save()

        attribuer_role(user, role)

        return JsonResponse(
            {
                "message": "Utilisateur créé avec succès.",
                "utilisateur": serialiser_utilisateur(user),
            },
            status=201,
        )


# ============================================================
# API : MODIFICATION ET SUPPRESSION D'UN UTILISATEUR
# PATCH  : modifier compte, rôle, statut ou mot de passe
# DELETE : supprimer un compte
# ============================================================

class GestionUtilisateurDetailView(APIView):

    permission_classes = [IsAdministrateur]

    def get_utilisateur(self, user_id):

        try:
            return User.objects.get(pk=user_id)

        except User.DoesNotExist:
            return None

    # --------------------------------------------------------
    # MODIFICATION
    # --------------------------------------------------------

    def patch(self, request, user_id):

        user = self.get_utilisateur(user_id)

        if user is None:
            return JsonResponse(
                {
                    "detail": "Utilisateur introuvable."
                },
                status=404,
            )

        # ----------------------------------------------------
        # PROTECTION DES COMPTES ADMINISTRATEURS
        # ----------------------------------------------------

        if user.is_superuser:
            return JsonResponse(
                {
                    "detail": (
                        "La modification des comptes administrateurs "
                        "n'est pas autorisée depuis cette interface."
                    )
                },
                status=403,
            )

        # ----------------------------------------------------
        # VALIDATION PRÉALABLE DU RÔLE
        # ----------------------------------------------------

        if "role" in request.data:

            role = request.data.get("role")

            if role not in [
                "archiviste",
                "utilisateur",
            ]:

                return JsonResponse(
                    {
                        "detail": (
                            "Rôle invalide. "
                            "Choisissez archiviste ou utilisateur."
                        )
                    },
                    status=400,
                )

        # ----------------------------------------------------
        # NOM D'UTILISATEUR
        # ----------------------------------------------------

        if "username" in request.data:

            username = request.data.get(
                "username", ""
            ).strip()

            if not username:
                return JsonResponse(
                    {
                        "detail": (
                            "Le nom d'utilisateur "
                            "ne peut pas être vide."
                        )
                    },
                    status=400,
                )

            if User.objects.filter(
                username__iexact=username
            ).exclude(
                pk=user.pk
            ).exists():

                return JsonResponse(
                    {
                        "detail": (
                            "Ce nom d'utilisateur "
                            "est déjà utilisé."
                        )
                    },
                    status=400,
                )

            user.username = username

        # ----------------------------------------------------
        # EMAIL
        # ----------------------------------------------------

        if "email" in request.data:

            email = request.data.get(
                "email", ""
            ).strip().lower()

            email_valide, erreur_email, email = (
                valider_email_unique(
                    email,
                    utilisateur_exclu=user,
                )
            )

            if not email_valide:
                return JsonResponse(
                    {
                        "detail": erreur_email,
                        "field": "email",
                    },
                    status=400,
                )

            user.email = email

        # ----------------------------------------------------
        # STATUT DU COMPTE
        # ----------------------------------------------------

        if "is_active" in request.data:

            is_active = request.data.get(
                "is_active"
            )

            if not isinstance(is_active, bool):
                return JsonResponse(
                    {
                        "detail": (
                            "Le statut is_active doit être "
                            "true ou false."
                        )
                    },
                    status=400,
                )

            if (
                user.id == request.user.id
                and not is_active
            ):

                return JsonResponse(
                    {
                        "detail": (
                            "Vous ne pouvez pas désactiver "
                            "votre propre compte."
                        )
                    },
                    status=400,
                )

            user.is_active = is_active

        # ----------------------------------------------------
        # MOT DE PASSE
        # ----------------------------------------------------

        if "password" in request.data:

            password = request.data.get(
                "password", ""
            )

            if password:

                try:
                    validate_password(
                        password,
                        user=user,
                    )

                except ValidationError as erreur:
                    return JsonResponse(
                        {
                            "detail": list(erreur.messages)
                        },
                        status=400,
                    )

                user.set_password(password)

        # ----------------------------------------------------
        # ENREGISTREMENT
        # ----------------------------------------------------

        user.save()

        # ----------------------------------------------------
        # MODIFICATION DU RÔLE
        # ----------------------------------------------------

        if "role" in request.data:

            role = request.data.get("role")

            attribuer_role(
                user,
                role,
            )

        return JsonResponse({
            "message": "Utilisateur modifié avec succès.",
            "utilisateur": serialiser_utilisateur(user),
        })

    # --------------------------------------------------------
    # SUPPRESSION
    # --------------------------------------------------------

    def delete(self, request, user_id):

        user = self.get_utilisateur(user_id)

        if user is None:
            return JsonResponse(
                {
                    "detail": "Utilisateur introuvable."
                },
                status=404,
            )

        # ----------------------------------------------------
        # PROTECTION CONTRE L'AUTO-SUPPRESSION
        # ----------------------------------------------------

        if user.id == request.user.id:
            return JsonResponse(
                {
                    "detail": (
                        "Vous ne pouvez pas supprimer "
                        "votre propre compte."
                    )
                },
                status=400,
            )

        # ----------------------------------------------------
        # PROTECTION DES ADMINISTRATEURS
        # ----------------------------------------------------

        if user.is_superuser:
            return JsonResponse(
                {
                    "detail": (
                        "La suppression d'un administrateur "
                        "est interdite depuis cette interface."
                    )
                },
                status=403,
            )

        username = user.username

        user.delete()

        return JsonResponse({
            "message": (
                f"Le compte '{username}' a été supprimé."
            )
        })
