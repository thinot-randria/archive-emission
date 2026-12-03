import json
import logging
import os
import re
from .models import Chapitre, Theme

from django.db import transaction
from groq import Groq

from .models import Chapitre


logger = logging.getLogger(__name__)

GROQ_MODELE_CHAPITRES = "openai/gpt-oss-20b"
GROQ_TIMEOUT_CHAPITRES = 120
TAILLE_MAX_CHUNK = 18000


def _format_ms(ms):
    ms = max(0, int(ms))
    total_seconds = ms // 1000
    heures = total_seconds // 3600
    minutes = (total_seconds % 3600) // 60
    secondes = total_seconds % 60
    millisecondes = ms % 1000

    return (
        f"{heures:02d}:{minutes:02d}:"
        f"{secondes:02d}.{millisecondes:03d}"
    )


def _construire_chunks(segments):
    chunks = []
    chunk_actuel = []
    taille_actuelle = 0

    for segment in segments:
        texte = (segment.texte or "").strip()

        if not texte:
            continue

        ligne = (
            f"[{segment.debut_ms}-{segment.fin_ms}] "
            f"{texte}"
        )

        if (
            chunk_actuel
            and taille_actuelle + len(ligne) > TAILLE_MAX_CHUNK
        ):
            chunks.append(chunk_actuel)
            chunk_actuel = []
            taille_actuelle = 0

        chunk_actuel.append({
            "debut_ms": int(segment.debut_ms),
            "fin_ms": int(segment.fin_ms),
            "texte": texte,
        })

        taille_actuelle += len(ligne)

    if chunk_actuel:
        chunks.append(chunk_actuel)

    return chunks


def _appeler_groq_chapitres(segments_chunk, numero_chunk, total_chunks):
    api_key = os.getenv("GROQ_API_KEY")

    if not api_key:
        raise RuntimeError(
            "La variable GROQ_API_KEY est absente de l'environnement."
        )

    client = Groq(
        api_key=api_key,
        timeout=GROQ_TIMEOUT_CHAPITRES,
    )

    transcription_formatee = "\n".join(
        (
            f"[DEBUT={segment['debut_ms']}ms | "
            f"FIN={segment['fin_ms']}ms] "
            f"{segment['texte']}"
        )
        for segment in segments_chunk
    )

    debut_chunk = segments_chunk[0]["debut_ms"]
    fin_chunk = segments_chunk[-1]["fin_ms"]

    prompt_systeme = """
Tu es un expert en analyse et archivage audiovisuel.

Ta mission est de découper une transcription d'émission en chapitres
thématiques cohérents.

RÈGLES :
- Réponds uniquement en JSON valide.
- Les titres doivent être courts, précis et informatifs.
- Chaque chapitre doit correspondre à un sujet réellement abordé.
- Ne crée pas un chapitre pour chaque phrase.
- Regroupe les segments portant sur le même sujet.
- Respecte strictement l'ordre chronologique.
- Utilise exclusivement les timestamps fournis.
- Les débuts et fins doivent correspondre à des timestamps de segments.
- Ne crée aucune information absente de la transcription.
- Les résumés doivent être fidèles au contenu.
- Évite les chapitres trop courts ou artificiels.
- Un changement d'intervenant seul ne justifie pas un nouveau chapitre.
- Ne crée pas de chapitres vides.
- Couvre autant que possible toute la plage temporelle fournie.
- Si plusieurs sujets sont présents, sépare-les clairement.

FORMAT OBLIGATOIRE :
{
  "chapitres": [
    {
      "titre": "Titre du chapitre",
      "resume": "Résumé fidèle du sujet",
      "debut_ms": 0,
      "fin_ms": 10000
    }
  ]
}
""".strip()

    prompt_utilisateur = f"""
Analyse cette partie de transcription.

Partie {numero_chunk}/{total_chunks}
Intervalle : {debut_chunk} ms à {fin_chunk} ms

TRANSCRIPTION HORODATÉE :
{transcription_formatee}

Produis les chapitres thématiques de cette partie.
Les timestamps doivent provenir des limites des segments fournis.
Retourne exclusivement le JSON demandé.
""".strip()

    try:
        reponse = client.chat.completions.create(
            model=GROQ_MODELE_CHAPITRES,
            messages=[
                {
                    "role": "system",
                    "content": prompt_systeme,
                },
                {
                    "role": "user",
                    "content": prompt_utilisateur,
                },
            ],
            temperature=0.2,
            max_completion_tokens=4000,
        )

    except Exception as erreur:
        logger.exception("Erreur API Groq lors de la génération des chapitres.")
        raise RuntimeError(
            f"Erreur Groq lors de la génération des chapitres : {erreur}"
        ) from erreur

    if not reponse.choices:
        logger.error("Groq THEMES : aucune choice. Réponse=%s", reponse)
        raise RuntimeError(
            "Groq n'a retourné aucune réponse pour les thèmes."
        )

    choice = reponse.choices[0]
    message = choice.message

    logger.error(
        "DIAGNOSTIC GROQ THEMES | finish_reason=%s | content=%r | reasoning=%r | usage=%s",
        choice.finish_reason,
        getattr(message, "content", None),
        getattr(message, "reasoning", None),
        getattr(reponse, "usage", None),
    )

    contenu = message.content

    if not contenu or not contenu.strip():
        raise RuntimeError("Groq a retourné une réponse vide.")

    contenu = contenu.strip()

    # Nettoyage éventuel du JSON entouré de Markdown.
    contenu = re.sub(r"^```(?:json)?\s*", "", contenu)
    contenu = re.sub(r"\s*```$", "", contenu)

    try:
        donnees = json.loads(contenu)
    except json.JSONDecodeError as erreur:
        logger.error("Réponse JSON Groq invalide : %s", contenu[:2000])
        raise RuntimeError(
            "Groq a retourné un JSON invalide pour les chapitres."
        ) from erreur

    chapitres = donnees.get("chapitres")

    if not isinstance(chapitres, list):
        raise RuntimeError(
            "La réponse Groq ne contient pas de liste de chapitres valide."
        )

    return chapitres


def _valider_chapitres(chapitres_ia, segments, duree_ms):
    """
    Vérifie les chapitres retournés par l'IA.
    Les timestamps sont ramenés aux limites réelles des segments.
    """

    if not segments:
        raise ValueError("La transcription ne contient aucun segment.")

    debut_video = min(int(s.debut_ms) for s in segments)
    fin_video = max(int(s.fin_ms) for s in segments)

    if duree_ms and duree_ms > 0:
        fin_video = min(fin_video, duree_ms)

    limites_segments = {
        (int(s.debut_ms), int(s.fin_ms))
        for s in segments
    }

    chapitres_valides = []

    for chapitre in chapitres_ia:
        if not isinstance(chapitre, dict):
            continue

        titre = str(chapitre.get("titre", "")).strip()
        resume = str(chapitre.get("resume", "")).strip()

        try:
            debut = int(chapitre.get("debut_ms"))
            fin = int(chapitre.get("fin_ms"))
        except (TypeError, ValueError):
            continue

        if not titre or fin <= debut:
            continue

        debut = max(debut_video, debut)
        fin = min(fin_video, fin)

        if fin <= debut:
            continue

        # Les timestamps sont alignés sur les segments Whisper
        # les plus proches afin de ne pas créer de temps arbitraire.
        debut_segment = min(
            limites_segments,
            key=lambda intervalle: abs(intervalle[0] - debut)
        )

        fin_segment = min(
            limites_segments,
            key=lambda intervalle: abs(intervalle[1] - fin)
        )

        debut = debut_segment[0]
        fin = fin_segment[1]

        debut = max(debut_video, debut)
        fin = min(fin_video, fin)

        if fin <= debut:
            continue

        chapitres_valides.append({
            "titre": titre[:255],
            "resume": resume,
            "debut_ms": debut,
            "fin_ms": fin,
        })

    chapitres_valides.sort(key=lambda c: c["debut_ms"])

    # Élimination des chevauchements.
    resultat = []
    fin_precedente = debut_video

    for chapitre in chapitres_valides:
        debut = chapitre["debut_ms"]
        fin = chapitre["fin_ms"]

        if debut < fin_precedente:
            debut = fin_precedente

        if fin <= debut:
            continue

        chapitre["debut_ms"] = debut
        chapitre["fin_ms"] = fin

        resultat.append(chapitre)
        fin_precedente = fin

    if not resultat:
        raise RuntimeError(
            "Aucun chapitre valide n'a pu être généré par l'IA."
        )

    return resultat


def generer_chapitres(transcription):
    """
    Génère les chapitres d'une transcription via Groq
    et les sauvegarde dans la base.

    Les anciens chapitres sont conservés si la génération échoue.
    """

    segments = list(
        transcription.segments.order_by("numero")
    )

    segments = [
        segment
        for segment in segments
        if segment.texte and segment.texte.strip()
    ]

    if not segments:
        raise ValueError(
            "Impossible de générer les chapitres : "
            "la transcription ne contient aucun texte."
        )

    emission = transcription.emission

    duree_ms = int(
        (getattr(emission, "duree_secondes", 0) or 0) * 1000
    )

    chunks = _construire_chunks(segments)

    if not chunks:
        raise ValueError("Aucun contenu exploitable pour créer les chapitres.")

    chapitres_ia = []

    for numero, chunk in enumerate(chunks, start=1):
        logger.info(
            "Génération des chapitres : partie %s/%s, émission %s",
            numero,
            len(chunks),
            emission.id,
        )

        resultats = _appeler_groq_chapitres(
            chunk,
            numero,
            len(chunks),
        )

        chapitres_ia.extend(resultats)

    chapitres_valides = _valider_chapitres(
        chapitres_ia,
        segments,
        duree_ms,
    )

    # Les anciens chapitres ne sont supprimés qu'après
    # la réussite complète de la génération et validation.
    with transaction.atomic():
        Chapitre.objects.filter(emission=emission).delete()

        nouveaux_chapitres = []

        for ordre, chapitre in enumerate(chapitres_valides, start=1):
            nouveaux_chapitres.append(
                Chapitre(
                    emission=emission,
                    titre=chapitre["titre"],
                    resume=chapitre["resume"],
                    debut_ms=chapitre["debut_ms"],
                    fin_ms=chapitre["fin_ms"],
                    ordre=ordre,
                )
            )

        Chapitre.objects.bulk_create(nouveaux_chapitres)

    logger.info(
        "%s chapitres générés pour l'émission %s",
        len(chapitres_valides),
        emission.id,
    )

    return Chapitre.objects.filter(
        emission=emission
    ).order_by("ordre")

# ============================================================
# GÉNÉRATION AUTOMATIQUE DES THÈMES PAR IA
# ============================================================

GROQ_MODELE_THEMES = "openai/gpt-oss-20b"


def _appeler_groq_themes(segments_chunk, numero_chunk, total_chunks):
    """
    Analyse une partie de transcription et extrait les thèmes
    avec leurs descriptions et timestamps.
    """

    api_key = os.getenv("GROQ_API_KEY")

    if not api_key:
        raise RuntimeError(
            "La variable GROQ_API_KEY est absente de l'environnement."
        )

    client = Groq(
        api_key=api_key,
        timeout=GROQ_TIMEOUT_CHAPITRES,
    )

    transcription_formatee = "\n".join(
        (
            f"[DEBUT={segment['debut_ms']}ms | "
            f"FIN={segment['fin_ms']}ms] "
            f"{segment['texte']}"
        )
        for segment in segments_chunk
    )

    debut_chunk = segments_chunk[0]["debut_ms"]
    fin_chunk = segments_chunk[-1]["fin_ms"]

    prompt_systeme = """
Tu es un expert en analyse documentaire audiovisuelle
et en indexation intelligente d'archives vidéo.

Ta mission consiste à identifier les thèmes importants
d'une émission à partir de sa transcription.

RÈGLES :
- Réponds uniquement avec un JSON valide.
- Identifie les sujets réellement abordés.
- Ne crée aucune information absente de la transcription.
- Les thèmes doivent être pertinents, précis et concis.
- Évite les thèmes trop généraux ou insignifiants.
- Ne crée pas un thème pour chaque phrase.
- Regroupe les passages qui parlent du même sujet.
- Évite les doublons et les thèmes synonymes.
- Les descriptions doivent expliquer clairement le sujet.
- Respecte l'ordre chronologique des passages.
- Utilise uniquement les timestamps fournis.
- Le début et la fin doivent correspondre aux segments.
- Les timestamps doivent être exprimés en millisecondes.
- Un même thème peut être abordé sur plusieurs passages.
- Ne retourne pas de thème vide.

FORMAT JSON OBLIGATOIRE :

{
    "themes": [
        {
            "nom": "Installation de PHP",
            "description": "Présentation des méthodes d'installation de PHP sous Linux.",
            "debut_ms": 10000,
            "fin_ms": 45000
        }
    ]
}
""".strip()

    prompt_utilisateur = f"""
Analyse cette transcription pour identifier les thèmes.

Partie {numero_chunk}/{total_chunks}
Intervalle : {debut_chunk} ms à {fin_chunk} ms

TRANSCRIPTION :
{transcription_formatee}

Identifie les thèmes abordés dans cette partie.

Pour chaque thème, donne :
- un nom clair
- une description pertinente
- le timestamp de début
- le timestamp de fin

Retourne uniquement le JSON demandé.
""".strip()

    try:
        reponse = client.chat.completions.create(
            model=GROQ_MODELE_THEMES,
            messages=[
                {
                    "role": "system",
                    "content": prompt_systeme,
                },
                {
                    "role": "user",
                    "content": prompt_utilisateur,
                },
            ],
            temperature=0.2,
            max_completion_tokens=3000,
        )

    except Exception as erreur:
        logger.exception(
            "Erreur Groq lors de la génération des thèmes."
        )
        raise RuntimeError(
            f"Erreur Groq lors de la génération des thèmes : {erreur}"
        ) from erreur

    if not reponse.choices:
        logger.error(
            "GROQ THEMES DIAGNOSTIC : aucune choice. Réponse=%s",
            reponse,
        )
        raise RuntimeError(
            "Groq n'a retourné aucune réponse pour les thèmes."
        )

    choice = reponse.choices[0]
    message = choice.message

    logger.error(
        "DIAGNOSTIC GROQ THEMES | finish_reason=%s | content=%r | reasoning=%r | usage=%s",
        choice.finish_reason,
        getattr(message, "content", None),
        getattr(message, "reasoning", None),
        getattr(reponse, "usage", None),
    )

    contenu = message.content

    if not contenu or not contenu.strip():
        raise RuntimeError(
            "Groq a retourné une réponse vide pour les thèmes. "
            f"finish_reason={choice.finish_reason} | "
            f"usage={reponse.usage}"
        )

    contenu = contenu.strip()

    contenu = re.sub(
        r"^```(?:json)?\s*",
        "",
        contenu,
    )
    contenu = re.sub(
        r"\s*```$",
        "",
        contenu,
    )

    try:
        donnees = json.loads(contenu)

    except json.JSONDecodeError as erreur:
        logger.error(
            "JSON thèmes invalide : %s",
            contenu[:2000],
        )
        raise RuntimeError(
            "Groq a retourné un JSON invalide pour les thèmes."
        ) from erreur

    themes = donnees.get("themes")

    if not isinstance(themes, list):
        raise RuntimeError(
            "La réponse Groq ne contient pas de liste de thèmes."
        )

    return themes


def _valider_themes(themes_ia, segments, duree_ms):
    """
    Valide les thèmes générés et aligne leurs timestamps
    sur les segments réels de la transcription.
    """

    if not segments:
        raise ValueError(
            "La transcription ne contient aucun segment."
        )

    debut_video = min(
        int(segment.debut_ms)
        for segment in segments
    )

    fin_video = max(
        int(segment.fin_ms)
        for segment in segments
    )

    if duree_ms and duree_ms > 0:
        fin_video = min(fin_video, duree_ms)

    limites_segments = [
        (int(segment.debut_ms), int(segment.fin_ms))
        for segment in segments
    ]

    themes_valides = []
    noms_existants = set()

    for theme in themes_ia:

        if not isinstance(theme, dict):
            continue

        nom = str(
            theme.get("nom", "")
        ).strip()

        description = str(
            theme.get("description", "")
        ).strip()

        if not nom:
            continue

        cle_nom = nom.casefold()

        # Élimination des thèmes identiques.
        if cle_nom in noms_existants:
            continue

        try:
            debut = int(theme.get("debut_ms"))
            fin = int(theme.get("fin_ms"))

        except (TypeError, ValueError):
            continue

        if fin <= debut:
            continue

        debut = max(debut_video, debut)
        fin = min(fin_video, fin)

        if fin <= debut:
            continue

        # Alignement sur les limites réelles de Whisper.
        segment_debut = min(
            limites_segments,
            key=lambda intervalle: abs(
                intervalle[0] - debut
            ),
        )

        segment_fin = min(
            limites_segments,
            key=lambda intervalle: abs(
                intervalle[1] - fin
            ),
        )

        debut = segment_debut[0]
        fin = segment_fin[1]

        debut = max(debut_video, debut)
        fin = min(fin_video, fin)

        if fin <= debut:
            continue

        noms_existants.add(cle_nom)

        themes_valides.append({
            "nom": nom[:150],
            "description": description,
            "debut_ms": debut,
            "fin_ms": fin,
        })

    if not themes_valides:
        raise RuntimeError(
            "Aucun thème valide n'a été généré par l'IA."
        )

    return themes_valides


def generer_themes(transcription):
    """
    Génère les thèmes d'une transcription avec Groq
    puis les enregistre dans la base de données.

    Les thèmes existants sont conservés si la génération
    ou la validation échoue.
    """

    segments = list(
        transcription.segments.order_by("numero")
    )

    segments = [
        segment
        for segment in segments
        if segment.texte and segment.texte.strip()
    ]

    if not segments:
        raise ValueError(
            "Impossible de générer les thèmes : "
            "la transcription ne contient aucun texte."
        )

    emission = transcription.emission

    duree_ms = int(
        (getattr(emission, "duree_secondes", 0) or 0)
        * 1000
    )

    chunks = _construire_chunks(segments)

    if not chunks:
        raise ValueError(
            "Aucun contenu exploitable pour générer les thèmes."
        )

    themes_ia = []

    for numero, chunk in enumerate(chunks, start=1):

        logger.info(
            "Génération des thèmes : partie %s/%s, émission %s",
            numero,
            len(chunks),
            emission.id,
        )

        resultats = _appeler_groq_themes(
            chunk,
            numero,
            len(chunks),
        )

        themes_ia.extend(resultats)

    themes_valides = _valider_themes(
        themes_ia,
        segments,
        duree_ms,
    )

    # La suppression des anciens thèmes ne s'effectue
    # qu'après une génération et une validation réussies.
    with transaction.atomic():

        emission.themes.all().delete()

        nouveaux_themes = []

        for theme in themes_valides:

            nouveaux_themes.append(
                Theme(
                    emission=emission,
                    nom=theme["nom"],
                    description=theme["description"],
                    debut_ms=theme["debut_ms"],
                    fin_ms=theme["fin_ms"],
                )
            )

        Theme.objects.bulk_create(nouveaux_themes)

    logger.info(
        "%s thèmes générés pour l'émission %s",
        len(themes_valides),
        emission.id,
    )

    return Theme.objects.filter(
        emission=emission
    ).order_by("nom")
# ============================================================
# GÉNÉRATION AUTOMATIQUE DES POINTS ESSENTIELS PAR IA
# ============================================================

from .models import PointEssentiel

GROQ_MODELE_POINTS = "openai/gpt-oss-20b"


def _appeler_groq_points_essentiels(
    segments_chunk,
    numero_chunk,
    total_chunks,
):
    """
    Analyse la transcription et extrait les points essentiels.
    Chaque point contient un titre, une explication et un timestamp.
    """

    api_key = os.getenv("GROQ_API_KEY")

    if not api_key:
        raise RuntimeError(
            "La variable GROQ_API_KEY est absente de l'environnement."
        )

    client = Groq(
        api_key=api_key,
        timeout=GROQ_TIMEOUT_CHAPITRES,
    )

    transcription_formatee = "\n".join(
        (
            f"[DEBUT={segment['debut_ms']}ms | "
            f"FIN={segment['fin_ms']}ms] "
            f"{segment['texte']}"
        )
        for segment in segments_chunk
    )

    debut_chunk = segments_chunk[0]["debut_ms"]
    fin_chunk = segments_chunk[-1]["fin_ms"]

    prompt_systeme = """
Tu es un expert en analyse de contenu audiovisuel,
en archivage documentaire et en extraction d'informations.

Ta mission consiste à identifier les points essentiels
d'une émission à partir de sa transcription horodatée.

Un point essentiel représente une information importante,
une explication, une notion à retenir, une étape technique,
une recommandation, une définition ou une conclusion.

RÈGLES STRICTES :

- Réponds exclusivement en JSON valide.
- N'invente aucune information.
- Utilise exclusivement les informations de la transcription.
- Ne crée pas de points essentiels à partir de phrases insignifiantes.
- Ne répète pas plusieurs fois la même information.
- Chaque point doit présenter une information compréhensible.
- Le titre doit être court, précis et informatif.
- La description doit expliquer clairement l'information à retenir.
- La description doit être concise mais suffisamment détaillée.
- Ne crée pas de résumé général de l'émission.
- Ne transforme pas une simple phrase en point essentiel.
- Identifie les informations réellement utiles à retenir.
- Respecte l'ordre chronologique des informations.
- Utilise uniquement les timestamps fournis.
- Le début doit correspondre au début du passage concerné.
- La fin doit correspondre à la fin du passage concerné.
- Les timestamps doivent être exprimés en millisecondes.
- Ne crée pas de timestamps inexistants.
- Ne retourne aucun point vide.
- Limite le nombre de points essentiels aux informations
  réellement importantes.

FORMAT JSON OBLIGATOIRE :

{
    "points_essentiels": [
        {
            "titre": "Titre de l'information essentielle",
            "description": "Explication détaillée de l'information à retenir.",
            "debut_ms": 10000,
            "fin_ms": 25000
        }
    ]
}
""".strip()

    prompt_utilisateur = f"""
Analyse cette partie de transcription et identifie
les informations essentielles à retenir.

Partie {numero_chunk}/{total_chunks}
Intervalle : {debut_chunk} ms à {fin_chunk} ms

TRANSCRIPTION HORODATÉE :

{transcription_formatee}

Identifie les points essentiels réellement importants.

Pour chaque point, fournis :
- un titre précis
- une description informative
- le timestamp de début
- le timestamp de fin

Retourne exclusivement le JSON demandé.
""".strip()

    try:
        reponse = client.chat.completions.create(
            model=GROQ_MODELE_POINTS,
            messages=[
                {
                    "role": "system",
                    "content": prompt_systeme,
                },
                {
                    "role": "user",
                    "content": prompt_utilisateur,
                },
            ],
            temperature=0.2,
            max_completion_tokens=4000,
        )

    except Exception as erreur:
        logger.exception(
            "Erreur Groq lors de la génération des points essentiels."
        )

        raise RuntimeError(
            f"Erreur Groq lors de la génération des points essentiels : "
            f"{erreur}"
        ) from erreur

    if not reponse.choices:
        raise RuntimeError(
            "Groq n'a retourné aucune réponse pour les points essentiels."
        )

    choice = reponse.choices[0]
    message = choice.message

    contenu = message.content

    if not contenu or not contenu.strip():
        raise RuntimeError(
            "Groq a retourné une réponse vide pour les points essentiels. "
            f"finish_reason={choice.finish_reason}"
        )

    contenu = contenu.strip()

    # Nettoyage éventuel des balises Markdown.
    contenu = re.sub(
        r"^```(?:json)?\s*",
        "",
        contenu,
    )

    contenu = re.sub(
        r"\s*```$",
        "",
        contenu,
    )

    try:
        donnees = json.loads(contenu)

    except json.JSONDecodeError as erreur:
        logger.error(
            "JSON points essentiels invalide : %s",
            contenu[:2000],
        )

        raise RuntimeError(
            "Groq a retourné un JSON invalide pour les points essentiels."
        ) from erreur

    points = donnees.get("points_essentiels")

    if not isinstance(points, list):
        raise RuntimeError(
            "La réponse Groq ne contient pas de liste valide "
            "de points essentiels."
        )

    return points


def _valider_points_essentiels(
    points_ia,
    segments,
    duree_ms,
):
    """
    Valide les points essentiels générés par l'IA.

    Vérifications :
    - titres et descriptions obligatoires ;
    - timestamps valides ;
    - limites de la vidéo respectées ;
    - timestamps alignés sur les segments ;
    - suppression des doublons.
    """

    if not segments:
        raise ValueError(
            "La transcription ne contient aucun segment."
        )

    debut_video = min(
        int(segment.debut_ms)
        for segment in segments
    )

    fin_video = max(
        int(segment.fin_ms)
        for segment in segments
    )

    if duree_ms and duree_ms > 0:
        fin_video = min(
            fin_video,
            duree_ms,
        )

    limites_segments = [
        (
            int(segment.debut_ms),
            int(segment.fin_ms),
        )
        for segment in segments
    ]

    points_valides = []
    titres_existants = set()

    for point in points_ia:

        if not isinstance(point, dict):
            continue

        titre = str(
            point.get("titre", "")
        ).strip()

        description = str(
            point.get("description", "")
        ).strip()

        if not titre or not description:
            continue

        # Élimination des titres identiques.
        cle_titre = re.sub(
            r"\s+",
            " ",
            titre.casefold(),
        )

        if cle_titre in titres_existants:
            continue

        try:
            debut = int(point.get("debut_ms"))
            fin = int(point.get("fin_ms"))

        except (TypeError, ValueError):
            continue

        if fin <= debut:
            continue

        # Protection contre les timestamps hors vidéo.
        debut = max(
            debut_video,
            min(debut, fin_video),
        )

        fin = max(
            debut_video,
            min(fin, fin_video),
        )

        if fin <= debut:
            continue

        # Alignement du début sur le segment réel le plus proche.
        segment_debut = min(
            limites_segments,
            key=lambda intervalle: abs(
                intervalle[0] - debut
            ),
        )

        # Alignement de la fin sur le segment réel le plus proche.
        segment_fin = min(
            limites_segments,
            key=lambda intervalle: abs(
                intervalle[1] - fin
            ),
        )

        debut = segment_debut[0]
        fin = segment_fin[1]

        debut = max(
            debut_video,
            debut,
        )

        fin = min(
            fin_video,
            fin,
        )

        if fin <= debut:
            continue

        titres_existants.add(cle_titre)

        points_valides.append({
            "titre": titre[:255],
            "description": description,
            "debut_ms": debut,
            "fin_ms": fin,
        })

    # Tri chronologique.
    points_valides.sort(
        key=lambda point: (
            point["debut_ms"],
            point["fin_ms"],
        )
    )

    if not points_valides:
        raise RuntimeError(
            "Aucun point essentiel valide n'a été généré par l'IA."
        )

    return points_valides


def generer_points_essentiels(transcription):
    """
    Génère les points essentiels d'une transcription
    via Groq puis les sauvegarde dans la base de données.

    Les anciens points essentiels sont conservés
    si la génération échoue.
    """

    segments = list(
        transcription.segments.order_by("numero")
    )

    segments = [
        segment
        for segment in segments
        if segment.texte and segment.texte.strip()
    ]

    if not segments:
        raise ValueError(
            "Impossible de générer les points essentiels : "
            "la transcription ne contient aucun texte."
        )

    emission = transcription.emission

    duree_ms = int(
        (getattr(emission, "duree_secondes", 0) or 0)
        * 1000
    )

    chunks = _construire_chunks(segments)

    if not chunks:
        raise ValueError(
            "Aucun contenu exploitable pour générer les points essentiels."
        )

    points_ia = []

    for numero, chunk in enumerate(chunks, start=1):

        logger.info(
            "Génération des points essentiels : partie %s/%s, émission %s",
            numero,
            len(chunks),
            emission.id,
        )

        resultats = _appeler_groq_points_essentiels(
            chunk,
            numero,
            len(chunks),
        )

        points_ia.extend(resultats)

    points_valides = _valider_points_essentiels(
        points_ia,
        segments,
        duree_ms,
    )

    # La suppression des anciens points se fait uniquement
    # si toute la génération a réussi.
    with transaction.atomic():

        PointEssentiel.objects.filter(
            emission=emission
        ).delete()

        nouveaux_points = []

        for ordre, point in enumerate(
            points_valides,
            start=1,
        ):

            nouveaux_points.append(
                PointEssentiel(
                    emission=emission,
                    titre=point["titre"],
                    description=point["description"],
                    debut_ms=point["debut_ms"],
                    fin_ms=point["fin_ms"],
                    ordre=ordre,
                )
            )

        PointEssentiel.objects.bulk_create(
            nouveaux_points
        )

    logger.info(
        "%s points essentiels générés pour l'émission %s",
        len(points_valides),
        emission.id,
    )

    return PointEssentiel.objects.filter(
        emission=emission
    ).order_by("ordre")