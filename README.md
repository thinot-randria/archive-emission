# ARCHIVE ÉMISSION

**ORTM · ANOSY — Patrimoine audiovisuel**

*La mémoire audiovisuelle de Madagascar.*

## Présentation du projet

Archive Émission est une application web destinée à faciliter la conservation, la gestion et l'exploitation des archives audiovisuelles de l'ORTM Anosy.

Le projet combine l'automatisation et l'intelligence artificielle pour transformer les vidéos d'émissions en ressources documentaires consultables et exploitables.

## Fonctionnalités principales

- **Gestion des archives vidéo :** importation, stockage et consultation des émissions.
- **Validation administrative :** contrôle des vidéos avant leur traitement.
- **Transcription automatique :** conversion de la parole en texte avec horodatage.
- **Résumé intelligent :** génération de résumés à partir des transcriptions.
- **Découpage en chapitres :** organisation du contenu des émissions.
- **Extraction des points essentiels :** identification des informations importantes.
- **Recherche intelligente :** recherche dans le contenu textuel des émissions.
- **Navigation synchronisée :** accès direct au passage vidéo correspondant à un résultat de recherche.
- **Assistant IA :** interaction avec les contenus archivés pour faciliter leur exploitation.
- **Gestion des utilisateurs :** accès organisé selon les rôles et les autorisations.

## Architecture technique

### Backend
- Python
- Django
- Django REST Framework
- PostgreSQL

### Frontend
- React
- TypeScript
- Vite
- Tailwind CSS
- Lucide Icons

### Intelligence artificielle et traitement
- FFmpeg pour l'extraction et le traitement audio.
- Faster-Whisper / service de transcription en ligne selon la configuration.
- Groq pour les traitements d'intelligence artificielle.

## Architecture de traitement

Le système adopte une architecture hybride afin de limiter la consommation des ressources de l'ordinateur :

- Stockage des vidéos et données dans l'environnement local.
- Extraction audio à la demande.
- Appels aux services d'intelligence artificielle en ligne.
- Exécution ponctuelle des traitements, sans worker permanent.

## Installation et lancement

Les instructions détaillées d'installation et de configuration seront complétées selon l'environnement de déploiement.

Le projet nécessite notamment Python, Node.js et PostgreSQL.

## Configuration et sécurité

Les informations sensibles doivent être conservées dans un fichier `.env` local.

Ne jamais publier :
- Les clés API.
- Les mots de passe de la base de données.
- La clé secrète Django.
- Les fichiers vidéo et données d'archives.

## Projet

**ARCHIVE ÉMISSION — ORTM ANOSY**

Automatisation et intelligence artificielle appliquées à la gestion des archives audiovisuelles.