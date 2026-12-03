
from django.conf import settings
from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
                CREATE UNIQUE INDEX auth_user_email_lower_unique
                ON auth_user (LOWER(email))
                WHERE email <> '';
            """,
            reverse_sql="""
                DROP INDEX IF EXISTS auth_user_email_lower_unique;
                """,
        ),
    ]
