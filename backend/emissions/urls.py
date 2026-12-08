from django.urls import path
from rest_framework.routers import DefaultRouter

from .notification_views import (
    NotificationListView,
    NotificationLireView,
    NotificationToutLireView,
)
from .views import EmissionViewSet

router = DefaultRouter()
router.register(r"emissions", EmissionViewSet, basename="emission")

urlpatterns = [
    path(
        "notifications/",
        NotificationListView.as_view(),
        name="notifications",
    ),
    path(
        "notifications/tout-lire/",
        NotificationToutLireView.as_view(),
        name="notifications_tout_lire",
    ),
    path(
        "notifications/<uuid:notification_id>/lire/",
        NotificationLireView.as_view(),
        name="notification_lire",
    ),
] + router.urls