
import mimetypes
import re
from pathlib import Path

from django.contrib import admin
from django.urls import include, path, re_path
from django.conf import settings
from django.http import Http404, HttpResponse, StreamingHttpResponse


def servir_video(request, chemin):
    """
    Sert les fichiers vidéo avec prise en charge des requêtes HTTP Range.
    Permet au navigateur de naviguer vers un horodatage précis.
    """

    if request.method not in ("GET", "HEAD"):
        response = HttpResponse(status=405)
        response["Allow"] = "GET, HEAD"
        return response

    racine = Path(settings.MEDIA_ROOT).resolve()
    fichier = (racine / chemin).resolve()

    # Empêche l'accès à des fichiers situés hors de MEDIA_ROOT.
    if not fichier.is_relative_to(racine) or not fichier.is_file():
        raise Http404("Fichier vidéo introuvable.")

    taille = fichier.stat().st_size

    debut = 0
    fin = taille - 1
    statut = 200

    range_header = request.headers.get("Range")

    if range_header and taille > 0:
        correspondance = re.fullmatch(
            r"bytes=(\d*)-(\d*)",
            range_header.strip()
        )

        if correspondance:
            debut_demande, fin_demande = correspondance.groups()

            if debut_demande:
                debut = int(debut_demande)
                fin = int(fin_demande) if fin_demande else taille - 1
            elif fin_demande:
                longueur = int(fin_demande)
                debut = max(0, taille - longueur)
                fin = taille - 1
            else:
                debut = taille

            if debut >= taille or fin < debut:
                response = HttpResponse(status=416)
                response["Content-Range"] = f"bytes */{taille}"
                response["Accept-Ranges"] = "bytes"
                return response

            fin = min(fin, taille - 1)
            statut = 206

    elif range_header and taille == 0:
        response = HttpResponse(status=416)
        response["Content-Range"] = "bytes */0"
        response["Accept-Ranges"] = "bytes"
        return response

    longueur = max(0, fin - debut + 1)

    type_mime, _ = mimetypes.guess_type(str(fichier))
    type_mime = type_mime or "application/octet-stream"

    if request.method == "HEAD":
        response = HttpResponse(status=statut)
    else:
        def generer_contenu():
            with fichier.open("rb") as flux:
                flux.seek(debut)
                restant = longueur

                while restant > 0:
                    bloc = flux.read(min(64 * 1024, restant))

                    if not bloc:
                        break

                    restant -= len(bloc)
                    yield bloc

        response = StreamingHttpResponse(
            generer_contenu(),
            status=statut,
            content_type=type_mime,
        )

    response["Accept-Ranges"] = "bytes"
    response["Content-Length"] = str(longueur)
    response["Content-Disposition"] = (
        f'inline; filename="{fichier.name}"'
    )

    if statut == 206:
        response["Content-Range"] = (
            f"bytes {debut}-{fin}/{taille}"
        )

    return response


urlpatterns = [
    path("admin/", admin.site.urls),

    path("api/", include("emissions.urls")),
    path("api/", include("transcriptions.urls")),
    path("api/", include("chapitres.urls")),

    path("api/auth/", include("authentication.urls")),
]

if settings.DEBUG:
    urlpatterns += [
        re_path(
            r"^media/(?P<chemin>.+)$",
            servir_video,
            name="media_video_range",
        ),
    ]
