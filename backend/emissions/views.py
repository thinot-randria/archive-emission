
import logging
from pathlib import Path

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.core.exceptions import ObjectDoesNotExist
from django.db import IntegrityError, transaction
from django.utils import timezone

from rest_framework import filters, status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from authentication.permissions import (
    IsAdministrateur,
    IsArchivisteOrAdministrateur,
)

from .models import Emission
from .notification_views import (
    clore_notifications_emission,
    notifier_nouvelle_emission,
)
from .serializers import EmissionSerializer, EmissionImportSerializer
from .services import (
    importer_fichier_video,
    generer_miniature_video,
)

from etapes.models import TacheTraitement
from etapes.services import traiter_tache

from transcriptions.models import Transcription


logger = logging.getLogger(__name__)


# =============================================================
# EXÉCUTION PONCTUELLE D'UNE TÂCHE
# =============================================================

def executer_tache_ponctuelle(tache_id):
    """
    Exécute une seule tâche immédiatement.

    Aucun worker permanent n'est nécessaire.

    Étapes :
    1. Verrouiller la tâche.
    2. Vérifier qu'elle peut être exécutée.
    3. La passer en cours.
    4. Incrémenter le nombre de tentatives.
    5. Appeler le traitement existant.
    6. Récupérer son statut final.
    """

    with transaction.atomic():

        tache = (
            TacheTraitement.objects
            .select_related("emission")
            .select_for_update()
            .get(pk=tache_id)
        )

        if tache.statut == TacheTraitement.Statut.EN_COURS:
            return tache, False

        if tache.statut == TacheTraitement.Statut.TERMINEE:
            return tache, False

        if tache.statut in [
            TacheTraitement.Statut.ERREUR,
            TacheTraitement.Statut.ANNULEE,
        ]:
            return tache, False

        if tache.tentatives >= tache.max_tentatives:
            tache.statut = TacheTraitement.Statut.ERREUR
            tache.date_fin = timezone.now()
            tache.message_erreur = (
                "Nombre maximal de tentatives atteint."
            )

            tache.save(update_fields=[
                "statut",
                "date_fin",
                "message_erreur",
                "date_modification",
            ])

            return tache, False

        if (
            tache.emission.validation_admin
            != Emission.ValidationAdmin.VALIDEE
        ):
            tache.statut = TacheTraitement.Statut.ANNULEE
            tache.date_fin = timezone.now()
            tache.message_erreur = (
                "Traitement annulé : émission non validée."
            )

            tache.save(update_fields=[
                "statut",
                "date_fin",
                "message_erreur",
                "date_modification",
            ])

            return tache, False

        # Démarrage de la tâche.
        tache.statut = TacheTraitement.Statut.EN_COURS
        tache.tentatives += 1
        tache.date_debut = timezone.now()
        tache.date_fin = None
        tache.message_erreur = ""

        tache.save(update_fields=[
            "statut",
            "tentatives",
            "date_debut",
            "date_fin",
            "message_erreur",
            "date_modification",
        ])

        # Seule une transcription modifie le statut de l'émission.
        if (
            tache.type_tache
            == TacheTraitement.TypeTache.TRANSCRIPTION
        ):
            Emission.objects.filter(
                pk=tache.emission_id
            ).update(
                statut=Emission.Statut.EN_TRAITEMENT
            )

    # Le traitement est exécuté en dehors de la transaction SQL.
    # La connexion ne conserve donc pas de verrou pendant l'appel Groq.
    try:
        traiter_tache(tache_id)

    except Exception:
        logger.exception(
            "Erreur inattendue pendant l'exécution ponctuelle "
            "de la tâche %s.",
            tache_id,
        )

        # Sécurité supplémentaire si une exception échappe
        # à la gestion des erreurs du worker.
        with transaction.atomic():

            tache = (
                TacheTraitement.objects
                .select_for_update()
                .get(pk=tache_id)
            )

            if tache.statut == TacheTraitement.Statut.EN_COURS:

                tache.statut = TacheTraitement.Statut.ERREUR
                tache.date_fin = timezone.now()
                tache.message_erreur = (
                    "Erreur inattendue pendant le traitement."
                )

                tache.save(update_fields=[
                    "statut",
                    "date_fin",
                    "message_erreur",
                    "date_modification",
                ])

                if (
                    tache.type_tache
                    == TacheTraitement.TypeTache.TRANSCRIPTION
                ):
                    Emission.objects.filter(
                        pk=tache.emission_id
                    ).update(
                        statut=Emission.Statut.ERREUR
                    )

    tache = (
        TacheTraitement.objects
        .select_related("emission")
        .get(pk=tache_id)
    )

    return tache, True


def reponse_tache(tache, type_traitement):
    """
    Construit la réponse HTTP après une exécution ponctuelle.
    """

    if tache.statut == TacheTraitement.Statut.TERMINEE:

        if type_traitement == "transcription":
            message = "Transcription terminée avec succès."

        else:
            message = "Résumé IA généré avec succès."

        code_http = status.HTTP_200_OK

    elif tache.statut == TacheTraitement.Statut.EN_ATTENTE:

        message = (
            "Le traitement a échoué et pourra être relancé. "
            "Consultez le message d'erreur."
        )

        code_http = status.HTTP_500_INTERNAL_SERVER_ERROR

    elif tache.statut == TacheTraitement.Statut.ERREUR:

        message = (
            "Le traitement a échoué. "
            "Le nombre maximal de tentatives a été atteint."
        )

        code_http = status.HTTP_500_INTERNAL_SERVER_ERROR

    elif tache.statut == TacheTraitement.Statut.EN_COURS:

        message = "Cette tâche est déjà en cours d'exécution."

        code_http = status.HTTP_409_CONFLICT

    else:

        message = "Le traitement n'a pas pu être exécuté."

        code_http = status.HTTP_409_CONFLICT

    return Response(
        {
            "detail": message,
            "tache_id": str(tache.id),
            "type_tache": tache.type_tache,
            "statut": tache.statut,
            "tentatives": tache.tentatives,
            "max_tentatives": tache.max_tentatives,
            "message_erreur": tache.message_erreur,
            "date_debut": (
                tache.date_debut.isoformat()
                if tache.date_debut
                else None
            ),
            "date_fin": (
                tache.date_fin.isoformat()
                if tache.date_fin
                else None
            ),
        },
        status=code_http,
    )


class EmissionViewSet(viewsets.ModelViewSet):
    """
    API de gestion des émissions.

    Permissions :
    - Consultation : accessible sans connexion.
    - Importation : administrateur ou archiviste.
    - Modification : administrateur ou archiviste.
    - Transcription : administrateur ou archiviste.
    - Résumé IA : administrateur ou archiviste.
    - Validation : administrateur uniquement.
    - Suppression : administrateur uniquement.

    Les traitements sont exécutés ponctuellement.
    Aucun worker permanent n'est nécessaire.
    """

    queryset = Emission.objects.all()
    serializer_class = EmissionSerializer

    filter_backends = [
        filters.SearchFilter,
        filters.OrderingFilter,
    ]

    search_fields = [
        "titre",
        "description",
        "source",
        "categorie",
    ]

    ordering_fields = [
        "titre",
        "date_diffusion",
        "date_creation",
    ]

    ordering = ["-date_creation"]

    def get_serializer_class(self):
        if self.action == "importer":
            return EmissionImportSerializer

        return EmissionSerializer

    # =========================================================
    # PERMISSIONS
    # =========================================================

    def get_permissions(self):
        actions_archiviste = [
            "importer",
            "create",
            "update",
            "partial_update",
            "transcrire",
            "resumer",
        ]

        actions_administrateur = [
            "valider",
            "destroy",
        ]

        if self.action in actions_administrateur:
            permission_classes = [
                IsAdministrateur
            ]

        elif self.action in actions_archiviste:
            permission_classes = [
                IsArchivisteOrAdministrateur
            ]

        else:
            permission_classes = [
                AllowAny
            ]

        return [
            permission()
            for permission in permission_classes
        ]

    # =========================================================
    # IMPORTATION
    # =========================================================

    @action(
        detail=False,
        methods=["post"],
        url_path="importer",
        parser_classes=[MultiPartParser, FormParser],
    )
    def importer(self, request):
        """
        Importe une vidéo et génère sa miniature.

        Aucune transcription n'est lancée automatiquement.
        L'émission attend obligatoirement sa validation.
        """

        serializer = EmissionImportSerializer(
            data=request.data
        )

        serializer.is_valid(
            raise_exception=True
        )

        donnees = serializer.validated_data
        fichier = donnees.pop("fichier")

        try:
            chemin_video, duree = importer_fichier_video(
                fichier
            )

        except ValueError as erreur:
            return Response(
                {"fichier": str(erreur)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        except Exception:
            logger.exception(
                "Erreur pendant l'analyse de la vidéo."
            )

            return Response(
                {
                    "detail": (
                        "Erreur interne lors de l'importation."
                    )
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        chemin_miniature = None

        try:
            chemin_miniature = generer_miniature_video(
                chemin_video,
                duree,
            )

        except Exception:
            logger.exception(
                "Impossible de générer la miniature de la vidéo."
            )

        try:
            with transaction.atomic():

                emission = Emission.objects.create(
                    titre=donnees["titre"],
                    description=donnees.get("description"),
                    source=donnees.get("source", ""),
                    categorie=donnees.get(
                        "categorie",
                        Emission.Categorie.AUTRE,
                    ),
                    date_diffusion=donnees.get(
                        "date_diffusion"
                    ),
                    duree_secondes=duree,
                    nom_fichier=Path(fichier.name).name,
                    chemin_video=chemin_video,
                    chemin_miniature=chemin_miniature,
                    statut=Emission.Statut.EN_ATTENTE,
                    validation_admin=(
                        Emission.ValidationAdmin.EN_ATTENTE
                    ),
                )

        except Exception:
            stockage = FileSystemStorage(
                location=settings.MEDIA_ROOT
            )

            stockage.delete(chemin_video)

            if chemin_miniature:
                stockage.delete(chemin_miniature)

            logger.exception(
                "Erreur pendant la création de l'émission."
            )

            return Response(
                {
                    "detail": (
                        "Impossible d'enregistrer l'émission."
                    )
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        logger.info(
            "Émission importée en attente de validation : %s",
            emission.id,
        )

        try:
            notifier_nouvelle_emission(emission, request.user)
        except Exception:
            logger.exception(
                "Impossible de créer la notification d'importation."
            )

        return Response(
            EmissionSerializer(
                emission,
                context={"request": request},
            ).data,
            status=status.HTTP_201_CREATED,
        )

    # =========================================================
    # VALIDATION ADMINISTRATIVE
    # =========================================================

    @action(
        detail=True,
        methods=["post"],
        url_path="valider",
    )
    def valider(self, request, pk=None):
        """
        Valide une émission.

        Réservé à l'administrateur.
        """

        self.get_object()

        with transaction.atomic():

            emission = (
                Emission.objects
                .select_for_update()
                .get(pk=pk)
            )

            if (
                emission.validation_admin
                == Emission.ValidationAdmin.VALIDEE
            ):
                return Response(
                    {
                        "detail": (
                            "Cette émission est déjà validée."
                        ),
                        "validation_admin": (
                            emission.validation_admin
                        ),
                        "date_validation": (
                            emission.date_validation.isoformat()
                            if emission.date_validation
                            else None
                        ),
                        "validee_par": (
                            emission.validee_par.username
                            if emission.validee_par
                            else None
                        ),
                    },
                    status=status.HTTP_200_OK,
                )

            emission.validation_admin = (
                Emission.ValidationAdmin.VALIDEE
            )

            emission.date_validation = timezone.now()
            emission.validee_par = request.user

            emission.save(
                update_fields=[
                    "validation_admin",
                    "date_validation",
                    "validee_par",
                    "date_modification",
                ]
            )

        clore_notifications_emission(emission)

        logger.info(
            "Émission %s validée par l'administrateur %s.",
            emission.id,
            request.user.username,
        )

        return Response(
            {
                "detail": "Émission validée avec succès.",
                "emission_id": str(emission.id),
                "validation_admin": emission.validation_admin,
                "date_validation": (
                    emission.date_validation.isoformat()
                ),
                "validee_par": request.user.username,
            },
            status=status.HTTP_200_OK,
        )

    # =========================================================
    # TRANSCRIPTION PONCTUELLE
    # =========================================================

    @action(
        detail=True,
        methods=["post"],
        url_path="transcrire",
    )
    def transcrire(self, request, pk=None):
        """
        Lance immédiatement la transcription d'une émission validée.

        Fonctionnement :
        - vérification de la validation administrative ;
        - vérification des tâches existantes ;
        - création ou réutilisation d'une tâche ;
        - exécution ponctuelle ;
        - retour du résultat et du statut.

        Aucun worker permanent n'est utilisé.
        """

        self.get_object()

        try:
            with transaction.atomic():

                emission = (
                    Emission.objects
                    .select_for_update()
                    .get(pk=pk)
                )

                if (
                    emission.validation_admin
                    != Emission.ValidationAdmin.VALIDEE
                ):
                    return Response(
                        {
                            "detail": (
                                "Cette émission doit être validée "
                                "par un administrateur avant "
                                "de pouvoir être transcrite."
                            ),
                            "validation_admin": (
                                emission.validation_admin
                            ),
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                # Une tâche déjà en cours ne doit pas être relancée.
                tache_en_cours = (
                    TacheTraitement.objects
                    .filter(
                        emission=emission,
                        type_tache=(
                            TacheTraitement.TypeTache.TRANSCRIPTION
                        ),
                        statut=TacheTraitement.Statut.EN_COURS,
                    )
                    .order_by("-date_creation")
                    .first()
                )

                if tache_en_cours:
                    return Response(
                        {
                            "detail": (
                                "Une transcription est déjà en cours."
                            ),
                            "tache_id": str(tache_en_cours.id),
                            "statut": tache_en_cours.statut,
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                # Réutiliser une tâche en attente si elle existe.
                tache = (
                    TacheTraitement.objects
                    .filter(
                        emission=emission,
                        type_tache=(
                            TacheTraitement.TypeTache.TRANSCRIPTION
                        ),
                        statut=TacheTraitement.Statut.EN_ATTENTE,
                    )
                    .order_by("-date_creation")
                    .first()
                )

                if tache is None:

                    tache = TacheTraitement.objects.create(
                        emission=emission,
                        type_tache=(
                            TacheTraitement.TypeTache.TRANSCRIPTION
                        ),
                        statut=(
                            TacheTraitement.Statut.EN_ATTENTE
                        ),
                    )

                if tache.tentatives >= tache.max_tentatives:
                    return Response(
                        {
                            "detail": (
                                "Le nombre maximal de tentatives "
                                "a été atteint pour cette tâche."
                            ),
                            "tache_id": str(tache.id),
                            "statut": tache.statut,
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

        except IntegrityError:
            logger.exception(
                "Erreur d'intégrité pendant la préparation "
                "de la transcription de l'émission %s.",
                pk,
            )

            return Response(
                {
                    "detail": (
                        "Impossible de préparer la transcription."
                    )
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        logger.info(
            "Lancement ponctuel de la transcription : émission %s, tâche %s.",
            emission.id,
            tache.id,
        )

        # Exécution immédiate, sans worker permanent.
        tache, executee = executer_tache_ponctuelle(
            tache.id
        )

        if not executee and tache.statut == TacheTraitement.Statut.EN_COURS:
            return Response(
                {
                    "detail": "Cette tâche est déjà en cours.",
                    "tache_id": str(tache.id),
                    "statut": tache.statut,
                },
                status=status.HTTP_409_CONFLICT,
            )

        return reponse_tache(
            tache,
            "transcription",
        )

    # =========================================================
    # RÉSUMÉ IA PONCTUEL
    # =========================================================

    @action(
        detail=True,
        methods=["post"],
        url_path="resumer",
    )
    def resumer(self, request, pk=None):
        """
        Lance immédiatement la génération du résumé IA.

        Conditions :
        - administrateur ou archiviste ;
        - émission validée ;
        - transcription terminée ;
        - présence de segments ;
        - aucun résumé terminé ;
        - aucune tâche de résumé en cours.

        Le résumé est exécuté ponctuellement avec Groq.
        Aucun worker permanent n'est nécessaire.
        """

        self.get_object()

        try:
            with transaction.atomic():

                emission = (
                    Emission.objects
                    .select_for_update()
                    .get(pk=pk)
                )

                if (
                    emission.validation_admin
                    != Emission.ValidationAdmin.VALIDEE
                ):
                    return Response(
                        {
                            "detail": (
                                "Cette émission doit être validée "
                                "avant de générer son résumé IA."
                            )
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                transcription = (
                    Transcription.objects
                    .filter(
                        emission=emission,
                        statut=Transcription.Statut.TERMINEE,
                    )
                    .order_by("-date_creation")
                    .first()
                )

                if not transcription:
                    return Response(
                        {
                            "detail": (
                                "Aucune transcription terminée "
                                "n'est disponible pour cette émission."
                            )
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                if not transcription.segments.exists():
                    return Response(
                        {
                            "detail": (
                                "La transcription ne contient aucun segment."
                            )
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                # Vérifier si un résumé terminé existe déjà.
                try:
                    resume_existant = transcription.resume

                except ObjectDoesNotExist:
                    resume_existant = None

                if (
                    resume_existant
                    and resume_existant.statut == "termine"
                ):
                    return Response(
                        {
                            "detail": "Le résumé IA existe déjà.",
                            "statut": "termine",
                        },
                        status=status.HTTP_200_OK,
                    )

                # Vérifier si une génération est déjà en cours.
                tache_en_cours = (
                    TacheTraitement.objects
                    .filter(
                        emission=emission,
                        type_tache=(
                            TacheTraitement.TypeTache.RESUME
                        ),
                        statut=TacheTraitement.Statut.EN_COURS,
                    )
                    .order_by("-date_creation")
                    .first()
                )

                if tache_en_cours:
                    return Response(
                        {
                            "detail": (
                                "La génération du résumé est déjà en cours."
                            ),
                            "tache_id": str(tache_en_cours.id),
                            "statut": tache_en_cours.statut,
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                # Réutiliser une tâche en attente si elle existe.
                tache = (
                    TacheTraitement.objects
                    .filter(
                        emission=emission,
                        type_tache=(
                            TacheTraitement.TypeTache.RESUME
                        ),
                        statut=TacheTraitement.Statut.EN_ATTENTE,
                    )
                    .order_by("-date_creation")
                    .first()
                )

                if tache is None:

                    tache = TacheTraitement.objects.create(
                        emission=emission,
                        type_tache=(
                            TacheTraitement.TypeTache.RESUME
                        ),
                        statut=(
                            TacheTraitement.Statut.EN_ATTENTE
                        ),
                    )

                if tache.tentatives >= tache.max_tentatives:
                    return Response(
                        {
                            "detail": (
                                "Le nombre maximal de tentatives "
                                "a été atteint pour cette tâche."
                            ),
                            "tache_id": str(tache.id),
                            "statut": tache.statut,
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

        except IntegrityError:
            logger.exception(
                "Erreur d'intégrité pendant la préparation "
                "du résumé de l'émission %s.",
                pk,
            )

            return Response(
                {
                    "detail": (
                        "Impossible de préparer la génération du résumé."
                    )
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        logger.info(
            "Lancement ponctuel du résumé IA : émission %s, tâche %s.",
            emission.id,
            tache.id,
        )

        # Exécution immédiate du résumé Groq.
        tache, executee = executer_tache_ponctuelle(
            tache.id
        )

        if not executee and tache.statut == TacheTraitement.Statut.EN_COURS:
            return Response(
                {
                    "detail": (
                        "La génération du résumé est déjà en cours."
                    ),
                    "tache_id": str(tache.id),
                    "statut": tache.statut,
                },
                status=status.HTTP_409_CONFLICT,
            )

        return reponse_tache(
            tache,
            "resume",
        )

    # =========================================================
    # SUPPRESSION
    # =========================================================

    def destroy(self, request, *args, **kwargs):
        """
        Supprime définitivement une émission et ses données associées.

        Suppression :
        - vidéo ;
        - miniature ;
        - transcriptions ;
        - segments ;
        - tâches de traitement ;
        - informations de l'émission.

        La suppression est refusée si un traitement est en cours.
        """

        emission_id = self.kwargs.get(
            self.lookup_url_kwarg or self.lookup_field
        )

        fichiers_a_supprimer = []

        try:
            with transaction.atomic():

                # Verrouiller les tâches avant l'émission.
                taches = list(
                    TacheTraitement.objects
                    .select_for_update()
                    .filter(emission_id=emission_id)
                )

                emission = (
                    Emission.objects
                    .select_for_update()
                    .get(pk=emission_id)
                )

                # Ne pas supprimer une émission en cours.
                if any(
                    tache.statut
                    == TacheTraitement.Statut.EN_COURS
                    for tache in taches
                ):
                    return Response(
                        {
                            "detail": (
                                "Impossible de supprimer cette émission : "
                                "un traitement est actuellement en cours. "
                                "Attendez sa fin avant de recommencer."
                            )
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                titre = emission.titre

                if emission.chemin_video:
                    fichiers_a_supprimer.append(
                        emission.chemin_video
                    )

                if emission.chemin_miniature:
                    fichiers_a_supprimer.append(
                        emission.chemin_miniature
                    )

                # Supprimer les données en base.
                emission.delete()

                logger.info(
                    "Émission supprimée de la base de données : %s",
                    titre,
                )

                # Supprimer les fichiers après validation SQL.
                def supprimer_fichiers():

                    try:
                        stockage = FileSystemStorage(
                            location=settings.MEDIA_ROOT
                        )

                        for chemin in fichiers_a_supprimer:

                            try:
                                stockage.delete(chemin)

                                logger.info(
                                    "Fichier supprimé : %s",
                                    chemin,
                                )

                            except Exception:
                                logger.exception(
                                    "Impossible de supprimer le fichier : %s",
                                    chemin,
                                )

                    except Exception:
                        logger.exception(
                            "Erreur lors du nettoyage des fichiers."
                        )

                transaction.on_commit(
                    supprimer_fichiers
                )

        except Emission.DoesNotExist:
            return Response(
                {
                    "detail": "Cette émission n'existe pas."
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        except Exception:
            logger.exception(
                "Erreur pendant la suppression de l'émission %s",
                emission_id,
            )

            return Response(
                {
                    "detail": (
                        "Une erreur est survenue pendant "
                        "la suppression de l'émission."
                    )
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response(
            status=status.HTTP_204_NO_CONTENT
        )
