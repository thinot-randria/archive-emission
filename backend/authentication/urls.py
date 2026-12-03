
from django.urls import path

from . import views

urlpatterns = [
    # Authentification
    path("csrf/", views.csrf_token, name="csrf_token"),
    path("login/", views.login_view, name="login"),
    path("logout/", views.logout_view, name="logout"),
    path("me/", views.me_view, name="me"),

    # Gestion des utilisateurs
    path("users/", views.GestionUtilisateursView.as_view(), name="users"),
    path(
        "users/<int:user_id>/",
        views.GestionUtilisateurDetailView.as_view(),
        name="user_detail",
    ),
]
