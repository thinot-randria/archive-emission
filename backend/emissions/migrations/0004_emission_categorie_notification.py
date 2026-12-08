import django.db.models.deletion
import uuid

from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("emissions", "0003_emission_date_validation_emission_validation_admin_and_more"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="emission",
            name="categorie",
            field=models.CharField(
                choices=[
                    ("journal", "Journal"),
                    ("magazine", "Magazine"),
                    ("debat", "Débat"),
                    ("documentaire", "Documentaire"),
                    ("culture", "Culture"),
                    ("sport", "Sport"),
                    ("jeunesse", "Jeunesse"),
                    ("divertissement", "Divertissement"),
                    ("autre", "Autre"),
                ],
                default="autre",
                max_length=30,
                verbose_name="Catégorie",
            ),
        ),
        migrations.CreateModel(
            name="Notification",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4,
                        editable=False,
                        primary_key=True,
                        serialize=False,
                    ),
                ),
                (
                    "type_notification",
                    models.CharField(
                        choices=[
                            ("nouvelle_emission", "Nouvelle émission"),
                        ],
                        default="nouvelle_emission",
                        max_length=40,
                    ),
                ),
                ("titre", models.CharField(max_length=180)),
                ("message", models.TextField()),
                ("lue", models.BooleanField(default=False)),
                ("date_creation", models.DateTimeField(auto_now_add=True)),
                (
                    "destinataire",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="notifications",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "emission",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="notifications",
                        to="emissions.emission",
                    ),
                ),
            ],
            options={
                "verbose_name": "Notification",
                "verbose_name_plural": "Notifications",
                "db_table": "notifications",
                "ordering": ["-date_creation"],
            },
        ),
    ]
