
import { useEffect, useRef, useState } from "react"
import {
  Video,
  RefreshCw,
  Clock,
  CalendarDays,
  Film,
  AlertCircle,
  Upload,
  X,
  FileVideo,
  CheckCircle2,
  LoaderCircle,
  PlayCircle,
  FileText,
  RotateCcw,
  ChevronRight,
  Languages,
  Trash2,
  Pencil,
  Save,
} from "lucide-react"
import "./EmissionsPage.css"

type RoleUtilisateur = "administrateur" | "archiviste" | "utilisateur"

interface TacheTranscription {
  id: string
  statut: string
  tentatives: number
  max_tentatives: number
  message_erreur: string
  date_creation: string
  date_debut: string | null
  date_fin: string | null
}

interface Emission {
  id: string
  titre: string
  description: string | null
  source: string
  categorie?: string
  date_diffusion: string | null
  duree_secondes: number | null
  nom_fichier: string
  chemin_miniature: string | null
  url_miniature: string | null
  url_video: string | null
  statut: string
  validation_admin: string
  date_validation: string | null
  validee_par_nom: string | null
  tache_transcription: TacheTranscription | null
  date_creation: string
  date_modification?: string
}

interface ResultatRechercheTranscription {
  segment_id: string
  texte: string
  debut_ms: number
  fin_ms: number
  locuteur: string | null
  emission: Emission
}

interface Segment {
  id: string
  numero: number
  debut_ms: number
  fin_ms: number
  texte: string
  locuteur?: string | null
  confiance?: number | null
}

interface Transcription {
  id: string
  emission: string
  langue: string
  moteur: string
  version_moteur: string
  statut: string
  date_creation: string
  date_modification: string
  segments: Segment[]
}

interface EmissionsPageProps {
  isSuperuser: boolean
  roleUtilisateur: RoleUtilisateur
  resultatAouvrir?: ResultatRechercheTranscription | null
  onResultatTraite?: () => void
  emissionAouvrirId?: string | null
  onEmissionOuverte?: () => void
}

const API_URL = "http://localhost:8000/api/"
const EMISSIONS_API_URL = `${API_URL}emissions/`
const IMPORT_API_URL = `${EMISSIONS_API_URL}importer/`
const CSRF_API_URL = `${API_URL}auth/csrf/`
const TAILLE_MAX = 5 * 1024 * 1024 * 1024
const MEDIA_BASE_URL = "http://localhost:8000"

function mediaUrl(url: string | null | undefined) {
  if (!url) return ""
  if (/^https?:\/\//i.test(url)) return url

  return `${MEDIA_BASE_URL}${url.startsWith("/") ? "" : "/"}${url}`
}

function normaliserTitre(titre: string): string {
  return titre
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase()
}

function formaterDuree(secondes: number | null) {
  if (secondes === null) return "Durée inconnue"

  const heures = Math.floor(secondes / 3600)
  const minutes = Math.floor((secondes % 3600) / 60)
  const reste = secondes % 60

  if (heures > 0) return `${heures} h ${minutes} min`
  if (minutes > 0) return `${minutes} min ${reste} s`
  return `${reste} secondes`
}

function formaterDate(date: string | null | undefined) {
  if (!date) return "Non renseignée"

  const valeur = new Date(date)

  if (Number.isNaN(valeur.getTime())) {
    return "Non renseignée"
  }

  return valeur.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function formaterHorodatage(milliseconds: number) {
  const total = Math.max(0, Math.floor(milliseconds / 1000))
  const heures = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secondes = total % 60

  return heures > 0
    ? `${String(heures).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secondes).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(secondes).padStart(2, "0")}`
}

function obtenirCookie(nom: string) {
  return document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(`${nom}=`))
    ?.split("=")[1]
}

function extraireErreur(data: any) {
  if (typeof data === "string") return data
  if (data?.detail) return data.detail
  if (data?.error) return data.error

  if (data && typeof data === "object") {
    const messages = Object.entries(data).map(([champ, valeur]) =>
      `${champ} : ${Array.isArray(valeur) ? valeur.join(" ") : String(valeur)}`
    )

    if (messages.length) return messages.join(" | ")
  }

  return "Une erreur est survenue."
}

function obtenirLibelleStatut(statut: string) {
  switch (statut) {
    case "terminee":
      return { label: "Terminée", className: "completed" }
    case "en_traitement":
    case "en_cours":
      return { label: "En cours", className: "processing" }
    case "erreur":
      return { label: "Erreur", className: "failed" }
    case "en_attente":
      return { label: "En attente", className: "pending" }
    default:
      return { label: "Non programmée", className: "pending" }
  }
}

function EmissionsPage({
  isSuperuser,
  roleUtilisateur,
  resultatAouvrir,
  onResultatTraite,
  emissionAouvrirId,
  onEmissionOuverte,
}: EmissionsPageProps) {
  // ============================================================
  // PERMISSIONS
  // ============================================================

  const estAdministrateur =
    isSuperuser || roleUtilisateur === "administrateur"

  const estArchiviste =
    roleUtilisateur === "archiviste" || estAdministrateur

  const peutImporter = estArchiviste
  const peutTranscrire = estArchiviste
  const peutValider = estAdministrateur
  const peutSupprimer = estAdministrateur

  // ============================================================
  // ETATS
  // ============================================================

  const [emissions, setEmissions] = useState<Emission[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState("")
  const [isRefreshing, setIsRefreshing] = useState(false)

  const [passageAouvrir, setPassageAouvrir] =
    useState<ResultatRechercheTranscription | null>(null)

  const [showImportForm, setShowImportForm] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [importError, setImportError] = useState("")
  const [importSuccess, setImportSuccess] = useState("")
  const [titre, setTitre] = useState("")
  const [description, setDescription] = useState("")
  const [source, setSource] = useState("")
  const [dateDiffusion, setDateDiffusion] = useState("")
  const [fichier, setFichier] = useState<File | null>(null)

  const [emissionSelectionnee, setEmissionSelectionnee] =
    useState<Emission | null>(null)

  const [transcriptions, setTranscriptions] = useState<Transcription[]>([])
  const [isLoadingTranscriptions, setIsLoadingTranscriptions] =
    useState(false)
  const [transcriptionError, setTranscriptionError] = useState("")
  const [isScheduling, setIsScheduling] = useState(false)
  const [isValidating, setIsValidating] = useState(false)
  const [actionMessage, setActionMessage] = useState("")
  const [isDeleting, setIsDeleting] = useState(false)

  // ============================================================
  // MODIFICATION DES METADONNEES
  // ============================================================

  const [showEditForm, setShowEditForm] = useState(false)
  const [isSavingEdit, setIsSavingEdit] = useState(false)
  const [editError, setEditError] = useState("")
  const [editTitre, setEditTitre] = useState("")
  const [editDescription, setEditDescription] = useState("")
  const [editSource, setEditSource] = useState("")
  const [editDateDiffusion, setEditDateDiffusion] = useState("")

  const videoRef = useRef<HTMLVideoElement>(null)

  // ============================================================
  // CHARGEMENT DES EMISSIONS
  // ============================================================

  const chargerEmissions = async (actualisation = false) => {
    if (actualisation) setIsRefreshing(true)
    else setIsLoading(true)

    setError("")

    try {
      const response = await fetch(EMISSIONS_API_URL, {
        method: "GET",
        credentials: "include",
      })

      if (!response.ok) {
        throw new Error("Impossible de récupérer les émissions.")
      }

      const data = await response.json()
      const liste = Array.isArray(data) ? data : data.results ?? []

      setEmissions(liste)

      if (emissionSelectionnee) {
        const actualisee = liste.find(
          (item: Emission) => item.id === emissionSelectionnee.id
        )

        if (actualisee) setEmissionSelectionnee(actualisee)
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Une erreur est survenue."
      )
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }

  useEffect(() => {
    chargerEmissions()
  }, [])

  // ============================================================
  // CHARGEMENT DES TRANSCRIPTIONS
  // ============================================================

  const chargerTranscriptions = async (emissionId: string) => {
    setIsLoadingTranscriptions(true)
    setTranscriptionError("")

    try {
      const response = await fetch(
        `${EMISSIONS_API_URL}${emissionId}/transcriptions/`,
        { credentials: "include" }
      )

      if (!response.ok) {
        throw new Error("Impossible de récupérer les transcriptions.")
      }

      const data = await response.json()

      setTranscriptions(
        Array.isArray(data) ? data : data.results ?? []
      )
    } catch (err) {
      setTranscriptionError(
        err instanceof Error ? err.message : "Erreur de chargement."
      )
    } finally {
      setIsLoadingTranscriptions(false)
    }
  }

  // ============================================================
  // OUVERTURE DE LA FICHE
  // ============================================================

  const ouvrirDetails = (emission: Emission) => {
    setEmissionSelectionnee(emission)
    setTranscriptions([])
    setActionMessage("")
    setTranscriptionError("")
    chargerTranscriptions(emission.id)
  }

  useEffect(() => {
    if (!resultatAouvrir) return

    setPassageAouvrir(resultatAouvrir)
    ouvrirDetails(resultatAouvrir.emission)

    onResultatTraite?.()
  }, [resultatAouvrir?.segment_id])

  useEffect(() => {
    if (!emissionAouvrirId || emissions.length === 0) return

    const trouvee = emissions.find(
      (emission) => emission.id === emissionAouvrirId
    )

    if (!trouvee) return

    ouvrirDetails(trouvee)
    onEmissionOuverte?.()
  }, [emissionAouvrirId, emissions])

  const fermerDetails = () => {
    if (isDeleting || isValidating || isSavingEdit) return

    setEmissionSelectionnee(null)
    setTranscriptions([])
    setActionMessage("")
    setPassageAouvrir(null)
  }

  // ============================================================
  // ACTUALISATION AUTOMATIQUE DES TRAITEMENTS
  // ============================================================

  useEffect(() => {
    if (!emissionSelectionnee) return

    const traitementActif = ["en_attente", "en_cours"].includes(
      emissionSelectionnee.tache_transcription?.statut ?? ""
    )

    if (!traitementActif) return

    const intervalle = window.setInterval(() => {
      chargerEmissions(true)
      chargerTranscriptions(emissionSelectionnee.id)
    }, 5000)

    return () => window.clearInterval(intervalle)
  }, [
    emissionSelectionnee?.id,
    emissionSelectionnee?.tache_transcription?.statut,
  ])

  // ============================================================
  // FORMULAIRE D'IMPORTATION
  // ============================================================

  const reinitialiserFormulaire = () => {
    setTitre("")
    setDescription("")
    setSource("")
    setDateDiffusion("")
    setFichier(null)
    setImportError("")
  }

  const fermerFormulaire = () => {
    if (isImporting) return

    setShowImportForm(false)
    reinitialiserFormulaire()
  }

  const handleSelectionFichier = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const selection = event.target.files?.[0]

    setImportError("")
    setFichier(null)

    if (!selection) return

    const extensions = [".mp4", ".mkv", ".avi", ".mov", ".webm"]

    const extension = selection.name
      .substring(selection.name.lastIndexOf("."))
      .toLowerCase()

    if (!extensions.includes(extension)) {
      setImportError(
        "Format non accepté. Choisissez MP4, MKV, AVI, MOV ou WEBM."
      )
      event.target.value = ""
      return
    }

    if (selection.size === 0) {
      setImportError("Le fichier sélectionné est vide.")
      event.target.value = ""
      return
    }

    if (selection.size > TAILLE_MAX) {
      setImportError("Le fichier dépasse la limite autorisée de 5 Go.")
      event.target.value = ""
      return
    }

    setFichier(selection)
  }

  // ============================================================
  // VERIFICATION DES DOUBLONS
  // ============================================================

  const titreExisteDeja = (
    titreAVerifier: string,
    emissionAExclureId?: string
  ) => {
    const titreNormalise = normaliserTitre(titreAVerifier)

    if (!titreNormalise) return false

    return emissions.some((emission) => {
      if (emissionAExclureId && emission.id === emissionAExclureId) {
        return false
      }

      return normaliserTitre(emission.titre) === titreNormalise
    })
  }

  // ============================================================
  // IMPORTATION
  // ============================================================

  const handleImport = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault()

    if (!peutImporter || isImporting) return

    setImportError("")
    setImportSuccess("")

    const titreNettoye = titre.trim()

    if (!titreNettoye) {
      setImportError("Veuillez renseigner le titre de l'émission.")
      return
    }

    if (titreNettoye.length > 255) {
      setImportError("Le titre ne doit pas dépasser 255 caractères.")
      return
    }

    if (titreExisteDeja(titreNettoye)) {
      setImportError(
        `Le titre « ${titreNettoye} » existe déjà. Veuillez choisir un autre titre.`
      )
      return
    }

    if (!fichier) {
      setImportError("Veuillez sélectionner un fichier vidéo.")
      return
    }

    setIsImporting(true)

    try {
      const csrfResponse = await fetch(CSRF_API_URL, {
        credentials: "include",
      })

      if (!csrfResponse.ok) {
        throw new Error(
          "Impossible de sécuriser la requête d'importation."
        )
      }

      const csrfToken = obtenirCookie("csrftoken")

      if (!csrfToken) {
        throw new Error("Token CSRF introuvable.")
      }

      const donnees = new FormData()

      donnees.append("titre", titreNettoye)
      donnees.append("fichier", fichier)

      if (description.trim()) {
        donnees.append("description", description.trim())
      }

      if (source.trim()) {
        donnees.append("source", source.trim())
      }

      if (dateDiffusion) {
        donnees.append("date_diffusion", dateDiffusion)
      }

      const response = await fetch(IMPORT_API_URL, {
        method: "POST",
        credentials: "include",
        headers: {
          "X-CSRFToken": decodeURIComponent(csrfToken),
        },
        body: donnees,
      })

      const data = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(extraireErreur(data))
      }

      setImportSuccess(
        `L'émission « ${data.titre || titreNettoye} » a été importée avec succès. Elle est en attente de validation administrative.`
      )

      reinitialiserFormulaire()
      setShowImportForm(false)

      await chargerEmissions(true)
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : "Erreur pendant l'importation."
      )
    } finally {
      setIsImporting(false)
    }
  }

  // ============================================================
  // MODIFICATION DES METADONNEES
  // ============================================================

  const ouvrirFormulaireModification = () => {
    if (!emissionSelectionnee || !estArchiviste) return

    setEditTitre(emissionSelectionnee.titre || "")
    setEditDescription(emissionSelectionnee.description || "")
    setEditSource(emissionSelectionnee.source || "")

    const date = emissionSelectionnee.date_diffusion
    setEditDateDiffusion(date ? date.slice(0, 10) : "")

    setEditError("")
    setShowEditForm(true)
  }

  const annulerModification = () => {
    if (isSavingEdit) return

    setShowEditForm(false)
    setEditError("")
  }

  const enregistrerModification = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault()

    if (!emissionSelectionnee || !estArchiviste || isSavingEdit) return

    const titreNettoye = editTitre.trim()

    if (!titreNettoye) {
      setEditError("Le titre de l'émission est obligatoire.")
      return
    }

    if (titreNettoye.length > 255) {
      setEditError("Le titre ne doit pas dépasser 255 caractères.")
      return
    }

    if (titreExisteDeja(titreNettoye, emissionSelectionnee.id)) {
      setEditError(
        `Le titre « ${titreNettoye} » est déjà utilisé par une autre émission. Veuillez choisir un autre titre.`
      )
      return
    }

    const emission = emissionSelectionnee

    setIsSavingEdit(true)
    setEditError("")
    setActionMessage("")

    try {
      const csrfResponse = await fetch(CSRF_API_URL, {
        credentials: "include",
      })

      if (!csrfResponse.ok) {
        throw new Error(
          "Impossible de sécuriser la requête de modification."
        )
      }

      const csrfToken = obtenirCookie("csrftoken")

      if (!csrfToken) {
        throw new Error("Token CSRF introuvable.")
      }

      const response = await fetch(
        `${EMISSIONS_API_URL}${emission.id}/`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-CSRFToken": decodeURIComponent(csrfToken),
          },
          body: JSON.stringify({
            titre: titreNettoye,
            description: editDescription.trim(),
            source: editSource.trim(),
            date_diffusion: editDateDiffusion || null,
          }),
        }
      )

      const data = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(extraireErreur(data))
      }

      const emissionModifiee: Emission = {
        ...emission,
        ...data,
        titre: data.titre ?? titreNettoye,
        description: data.description ?? editDescription.trim(),
        source: data.source ?? editSource.trim(),
        date_diffusion:
          data.date_diffusion ?? (editDateDiffusion || null),
      }

      setEmissions((precedentes) =>
        precedentes.map((item) =>
          item.id === emission.id ? emissionModifiee : item
        )
      )

      setEmissionSelectionnee(emissionModifiee)
      setShowEditForm(false)

      setActionMessage(
        "Les informations de l'émission ont été modifiées avec succès."
      )
    } catch (err) {
      setEditError(
        err instanceof Error
          ? err.message
          : "Impossible d'enregistrer les modifications."
      )
    } finally {
      setIsSavingEdit(false)
    }
  }

  // ============================================================
  // VALIDATION ADMINISTRATIVE
  // ============================================================

  const validerEmission = async () => {
    if (
      !emissionSelectionnee ||
      !peutValider ||
      isValidating ||
      isDeleting
    ) {
      return
    }

    const emission = emissionSelectionnee

    setIsValidating(true)
    setActionMessage("Validation administrative en cours...")

    try {
      const csrfResponse = await fetch(CSRF_API_URL, {
        credentials: "include",
      })

      if (!csrfResponse.ok) {
        throw new Error("Impossible de sécuriser la requête.")
      }

      const csrfToken = obtenirCookie("csrftoken")

      if (!csrfToken) {
        throw new Error("Token CSRF introuvable.")
      }

      const response = await fetch(
        `${EMISSIONS_API_URL}${emission.id}/valider/`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "X-CSRFToken": decodeURIComponent(csrfToken),
          },
        }
      )

      const data = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(extraireErreur(data))
      }

      setActionMessage(
        data.detail || "L'émission a été validée par l'administrateur."
      )

      await chargerEmissions(true)
      await chargerTranscriptions(emission.id)
    } catch (err) {
      setActionMessage(
        err instanceof Error
          ? err.message
          : "Impossible de valider cette émission."
      )
    } finally {
      setIsValidating(false)
    }
  }

  // ============================================================
  // TRANSCRIPTION
  // ============================================================

  const demanderTranscription = async () => {
    if (
      !peutTranscrire ||
      !emissionSelectionnee ||
      isDeleting ||
      emissionSelectionnee.validation_admin !== "validee"
    ) {
      return
    }

    setIsScheduling(true)
    setActionMessage("")

    try {
      const csrfResponse = await fetch(CSRF_API_URL, {
        credentials: "include",
      })

      if (!csrfResponse.ok) {
        throw new Error("Impossible de sécuriser la requête.")
      }

      const csrfToken = obtenirCookie("csrftoken")

      if (!csrfToken) {
        throw new Error("Token CSRF introuvable.")
      }

      const response = await fetch(
        `${EMISSIONS_API_URL}${emissionSelectionnee.id}/transcrire/`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "X-CSRFToken": decodeURIComponent(csrfToken),
          },
        }
      )

      const data = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(extraireErreur(data))
      }

      setActionMessage(
        data.detail ||
          "La transcription a été ajoutée à la file de traitement."
      )

      await chargerEmissions(true)
      await chargerTranscriptions(emissionSelectionnee.id)
    } catch (err) {
      setActionMessage(
        err instanceof Error
          ? err.message
          : "Impossible de programmer la transcription."
      )
    } finally {
      setIsScheduling(false)
    }
  }

  // ============================================================
  // SUPPRESSION
  // ============================================================

  const supprimerEmission = async () => {
    if (
      !peutSupprimer ||
      !emissionSelectionnee ||
      isDeleting ||
      isScheduling ||
      isValidating
    ) {
      return
    }

    const emission = emissionSelectionnee

    const confirmation = window.confirm(
      `ATTENTION : suppression définitive\n\n` +
        `Voulez-vous vraiment supprimer l'émission « ${emission.titre} » ?\n\n` +
        `Cette opération supprimera définitivement :\n` +
        `• La vidéo originale\n` +
        `• Sa miniature\n` +
        `• Les informations et métadonnées\n` +
        `• Toutes les transcriptions\n` +
        `• Tous les segments horodatés\n` +
        `• Toutes les tâches de traitement\n\n` +
        `Cette action est irréversible.`
    )

    if (!confirmation) return

    setIsDeleting(true)
    setActionMessage("Suppression en cours...")

    try {
      const csrfResponse = await fetch(CSRF_API_URL, {
        credentials: "include",
      })

      if (!csrfResponse.ok) {
        throw new Error(
          "Impossible de sécuriser la requête de suppression."
        )
      }

      const csrfToken = obtenirCookie("csrftoken")

      if (!csrfToken) {
        throw new Error("Token CSRF introuvable.")
      }

      const response = await fetch(
        `${EMISSIONS_API_URL}${emission.id}/`,
        {
          method: "DELETE",
          credentials: "include",
          headers: {
            "X-CSRFToken": decodeURIComponent(csrfToken),
          },
        }
      )

      const data = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(extraireErreur(data))
      }

      setEmissions((precedentes) =>
        precedentes.filter((item) => item.id !== emission.id)
      )

      setEmissionSelectionnee(null)
      setTranscriptions([])
      setActionMessage("")

      setImportSuccess(
        `L'émission « ${emission.titre} » et toutes ses données ont été supprimées définitivement.`
      )
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Impossible de supprimer cette émission."

      setActionMessage(message)
    } finally {
      setIsDeleting(false)
    }
  }

  // ============================================================
  // LECTURE VIDEO ET NAVIGATION CORRIGEE
  // ============================================================

  const deplacerVideo = (debutMs: number) => {
    const video = videoRef.current

    if (!video) {
      console.error("Lecteur vidéo introuvable.")
      return
    }

    const milliseconds = Number(debutMs)

    if (!Number.isFinite(milliseconds) || milliseconds < 0) {
      console.error("Horodatage invalide :", debutMs)
      return
    }

    const tempsEnSecondes = milliseconds / 1000

    const effectuerDeplacement = () => {
      const lecteur = videoRef.current

      if (!lecteur || lecteur !== video) return

      let tempsCible = tempsEnSecondes

      if (Number.isFinite(lecteur.duration) && lecteur.duration > 0) {
        tempsCible = Math.min(tempsCible, lecteur.duration)
      }

      lecteur.pause()

      let lectureLancee = false

      const reprendreLecture = () => {
        if (lectureLancee) return
        lectureLancee = true

        lecteur.removeEventListener("seeked", reprendreLecture)

        lecteur.play().catch((erreur) => {
          console.error("Impossible de démarrer la vidéo :", erreur)
        })
      }

      lecteur.addEventListener("seeked", reprendreLecture, {
        once: true,
      })

      try {
        lecteur.currentTime = tempsCible

        // Si le lecteur est déjà à cet instant, l'événement seeked
        // peut ne pas être déclenché. On démarre alors directement.
        if (
          !lecteur.seeking &&
          Math.abs(lecteur.currentTime - tempsCible) < 0.05
        ) {
          reprendreLecture()
        }
      } catch (erreur) {
        lecteur.removeEventListener("seeked", reprendreLecture)
        console.error("Erreur pendant le déplacement vidéo :", erreur)
      }
    }

    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
      effectuerDeplacement()
    } else {
      video.addEventListener("loadedmetadata", effectuerDeplacement, {
        once: true,
      })
    }
  }

  const allerAuSegment = (segment: Segment) => {
    deplacerVideo(segment.debut_ms)
  }

  const positionnerVideoSurResultat = () => {
    if (!passageAouvrir || !emissionSelectionnee) {
      return
    }

    if (passageAouvrir.emission.id !== emissionSelectionnee.id) {
      return
    }

    const debutMs = passageAouvrir.debut_ms

    setPassageAouvrir(null)
    deplacerVideo(debutMs)
  }

  useEffect(() => {
    if (!passageAouvrir || !emissionSelectionnee || !videoRef.current) {
      return
    }

    if (passageAouvrir.emission.id !== emissionSelectionnee.id) {
      return
    }

    if (
      videoRef.current.readyState >= HTMLMediaElement.HAVE_METADATA
    ) {
      positionnerVideoSurResultat()
    }
  }, [passageAouvrir, emissionSelectionnee?.id])

  // ============================================================
  // TRANSCRIPTION TERMINEE
  // ============================================================

  const transcriptionTerminee =
    [...transcriptions]
      .filter(
        (item) =>
          item.statut === "terminee" && item.segments?.length > 0
      )
      .sort(
        (a, b) =>
          new Date(b.date_creation).getTime() -
          new Date(a.date_creation).getTime()
      )[0] ??
    [...transcriptions]
      .filter((item) => item.statut === "terminee")
      .sort(
        (a, b) =>
          new Date(b.date_creation).getTime() -
          new Date(a.date_creation).getTime()
      )[0]

  const statutTache =
    emissionSelectionnee?.tache_transcription?.statut ?? ""

  const tacheActive = ["en_attente", "en_cours"].includes(statutTache)

  const statutAffiche = emissionSelectionnee
    ? emissionSelectionnee.validation_admin !== "validee"
      ? {
          label: "En attente de validation",
          className: "pending",
        }
      : obtenirLibelleStatut(
          emissionSelectionnee.tache_transcription?.statut ||
            emissionSelectionnee.statut
        )
    : null

  // ============================================================
  // AFFICHAGE
  // ============================================================

  return (
    <div className="emissions-page">
      {/* MESSAGE IMPORTATION / SUPPRESSION */}
      {importSuccess && (
        <div className="emissions-import-success" role="status">
          <CheckCircle2 size={20} />
          <span>{importSuccess}</span>

          <button
            type="button"
            onClick={() => setImportSuccess("")}
            aria-label="Fermer"
          >
            <X size={17} />
          </button>
        </div>
      )}

      {/* FORMULAIRE IMPORTATION */}
      {peutImporter && showImportForm && (
        <div
          className="emission-import-backdrop"
          onClick={fermerFormulaire}
          role="presentation"
        >
        <section
          className="emissions-import-panel emissions-import-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-emission-titre"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="emissions-import-heading">
            <div className="emissions-import-heading-icon">
              <Upload size={22} />
            </div>

            <div>
              <h3 id="import-emission-titre">Importer une nouvelle émission</h3>
              <p>
                Ajoutez une vidéo à la bibliothèque audiovisuelle de l'ORTM.
              </p>
            </div>

            <button
              type="button"
              className="emissions-import-close"
              onClick={fermerFormulaire}
              disabled={isImporting}
              aria-label="Fermer"
            >
              <X size={20} />
            </button>
          </div>

          <form onSubmit={handleImport}>
            <div className="emissions-form-grid">
              <div className="emissions-form-field full">
                <label htmlFor="emission-titre">
                  Titre de l'émission <span>*</span>
                </label>

                <input
                  id="emission-titre"
                  value={titre}
                  onChange={(e) => {
                    setTitre(e.target.value)
                    setImportError("")
                  }}
                  maxLength={255}
                  required
                  disabled={isImporting}
                  placeholder="Saisissez le titre de l'émission"
                />
              </div>

              <div className="emissions-form-field">
                <label htmlFor="emission-source">Source</label>

                <input
                  id="emission-source"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  disabled={isImporting}
                  placeholder="Ex. TVM, RNM..."
                />
              </div>

              <div className="emissions-form-field">
                <label htmlFor="emission-date">Date de diffusion</label>

                <input
                  id="emission-date"
                  type="date"
                  value={dateDiffusion}
                  onChange={(e) => setDateDiffusion(e.target.value)}
                  disabled={isImporting}
                />
              </div>

              <div className="emissions-form-field full">
                <label htmlFor="emission-description">Description</label>

                <textarea
                  id="emission-description"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={isImporting}
                  placeholder="Décrivez brièvement le contenu de l'émission..."
                />
              </div>

              <div className="emissions-form-field full">
                <label htmlFor="emission-fichier">
                  Fichier vidéo <span>*</span>
                </label>

                <label
                  htmlFor="emission-fichier"
                  className={`emissions-file-zone ${fichier ? "has-file" : ""}`}
                >
                  {fichier ? (
                    <>
                      <FileVideo size={29} />
                      <strong>{fichier.name}</strong>
                      <span>
                        {(fichier.size / (1024 * 1024)).toFixed(2)} Mo
                      </span>
                    </>
                  ) : (
                    <>
                      <Upload size={29} />
                      <strong>Sélectionner une vidéo</strong>
                      <span>
                        MP4, MKV, AVI, MOV ou WEBM · Maximum 5 Go
                      </span>
                    </>
                  )}
                </label>

                <input
                  id="emission-fichier"
                  className="emissions-file-input"
                  type="file"
                  accept=".mp4,.mkv,.avi,.mov,.webm,video/*"
                  onChange={handleSelectionFichier}
                  disabled={isImporting}
                  required
                />
              </div>
            </div>

            {importError && (
              <div className="emissions-import-error" role="alert">
                <AlertCircle size={19} />
                <span>{importError}</span>
              </div>
            )}

            <div className="emissions-import-actions">
              <button
                type="button"
                className="emissions-cancel-button"
                onClick={fermerFormulaire}
                disabled={isImporting}
              >
                Annuler
              </button>

              <button
                type="submit"
                className="emissions-submit-button"
                disabled={isImporting}
              >
                {isImporting ? (
                  <>
                    <LoaderCircle size={18} className="emissions-spinning" />
                    Importation en cours...
                  </>
                ) : (
                  <>
                    <Upload size={18} />
                    Importer l'émission
                  </>
                )}
              </button>
            </div>

            {isImporting && (
              <p className="emissions-upload-notice">
                Le transfert et l'enregistrement de la vidéo peuvent prendre
                plusieurs minutes.
              </p>
            )}
          </form>
        </section>
        </div>
      )}

      {/* BIBLIOTHEQUE */}
      <section className="emissions-library">
        <div className="emissions-library-heading">
          <div>
            <h3>Émissions archivées</h3>
            <p>
              {estAdministrateur
                ? "Consultez et gérez les vidéos archivées."
                : estArchiviste
                  ? "Consultez, importez et traitez les archives audiovisuelles."
                  : "Consultez les archives audiovisuelles disponibles."}
            </p>
          </div>

          <div className="emissions-library-actions">
            <button
              type="button"
              className="emissions-refresh-button"
              onClick={() => chargerEmissions(true)}
              disabled={isLoading || isRefreshing}
            >
              <RefreshCw
                size={16}
                className={isRefreshing ? "emissions-spinning" : ""}
              />
              Actualiser
            </button>

            {peutImporter && (
              <button
                type="button"
                className="emissions-import-button"
                onClick={() => {
                  setImportError("")
                  setImportSuccess("")
                  setShowImportForm(true)
                }}
              >
                <Upload size={17} />
                Importer une émission
              </button>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className="emissions-state">
            <RefreshCw size={25} className="emissions-spinning" />
            <p>Chargement des émissions...</p>
          </div>
        ) : error ? (
          <div className="emissions-state emissions-error">
            <AlertCircle size={27} />
            <p>{error}</p>

            <button type="button" onClick={() => chargerEmissions()}>
              Réessayer
            </button>
          </div>
        ) : emissions.length === 0 ? (
          <div className="emissions-state">
            <Film size={32} />
            <strong>Aucune émission enregistrée</strong>
            <p>Les émissions importées apparaîtront ici.</p>
          </div>
        ) : (
          <div className="emissions-grid">
            {emissions.map((emission) => {
              const statut =
                emission.validation_admin !== "validee"
                  ? {
                      label: "En attente de validation",
                      className: "pending",
                    }
                  : obtenirLibelleStatut(
                      emission.tache_transcription?.statut ||
                        emission.statut
                    )

              return (
                <button
                  type="button"
                  className="emission-card emission-card-button"
                  key={emission.id}
                  onClick={() => ouvrirDetails(emission)}
                >
                  <div className="emission-card-cover">
                    <div className="emission-cover-fallback">
                      <Video size={34} />
                    </div>

                    {emission.url_miniature && (
                      <img
                        className="emission-cover-image"
                        src={mediaUrl(emission.url_miniature)}
                        alt={`Miniature de ${emission.titre}`}
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.style.display = "none"
                        }}
                      />
                    )}

                    <div className="emission-cover-overlay" />

                    <span className={`emission-status ${statut.className}`}>
                      <span className="emission-status-dot" />
                      {statut.label}
                    </span>

                    <span className="emission-cover-duration">
                      <Clock size={13} />
                      {formaterDuree(emission.duree_secondes)}
                    </span>

                    <span className="emission-cover-open">
                      <PlayCircle size={17} />
                      Voir les détails
                    </span>
                  </div>

                  <div className="emission-card-content">
                    <h4>{emission.titre}</h4>

                    <p className="emission-description">
                      {emission.description ||
                        "Aucune description disponible."}
                    </p>

                    <div className="emission-card-divider" />

                    <div className="emission-metadata">
                      <div>
                        <span>Source</span>
                        <strong>
                          {emission.source || "Non renseignée"}
                        </strong>
                      </div>

                      <div>
                        <span>Durée</span>
                        <strong>
                          <Clock size={14} />
                          {formaterDuree(emission.duree_secondes)}
                        </strong>
                      </div>

                      <div>
                        <span>Date de diffusion</span>
                        <strong>
                          <CalendarDays size={14} />
                          {formaterDate(emission.date_diffusion)}
                        </strong>
                      </div>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* DETAIL DE L'EMISSION */}
      {emissionSelectionnee && (
        <div
          className="emission-detail-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              fermerDetails()
            }
          }}
        >
          <section
            className="emission-detail-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="emission-detail-title"
          >
            <header className="emission-detail-header">
              <div>
                <span className="emissions-eyebrow">
                  FICHE D'ARCHIVE ORTM
                </span>

                <h2 id="emission-detail-title">
                  {emissionSelectionnee.titre}
                </h2>
              </div>

              <button
                type="button"
                className="emissions-import-close"
                onClick={fermerDetails}
                disabled={isDeleting || isValidating || isSavingEdit}
                aria-label="Fermer la fiche"
              >
                <X size={21} />
              </button>
            </header>

            <div className="emission-detail-body">
              <div className="emission-detail-main">
                {/* LECTEUR VIDEO */}
                {emissionSelectionnee.url_video ? (
                  <video
                    ref={videoRef}
                    className="emission-detail-video"
                    controls
                    preload="metadata"
                    src={mediaUrl(emissionSelectionnee.url_video)}
                    onLoadedMetadata={positionnerVideoSurResultat}
                  >
                    Votre navigateur ne prend pas en charge la lecture vidéo.
                  </video>
                ) : (
                  <div className="emission-video-unavailable">
                    <Video size={34} />
                    <p>
                      Adresse de la vidéo indisponible dans la réponse API.
                    </p>
                  </div>
                )}

                {/* MODIFICATION DES METADONNEES */}
                {showEditForm && estArchiviste && (
                  <div className="emissions-import-panel emission-edit-panel">
                    <div className="emissions-import-heading">
                      <div className="emissions-import-heading-icon">
                        <Pencil size={20} />
                      </div>

                      <div>
                        <h3>Modifier l'émission</h3>
                        <p>
                          Modifiez les informations de cette archive sans
                          toucher à la vidéo.
                        </p>
                      </div>

                      <button
                        type="button"
                        className="emissions-import-close"
                        onClick={annulerModification}
                        disabled={isSavingEdit}
                        aria-label="Fermer le formulaire"
                      >
                        <X size={19} />
                      </button>
                    </div>

                    <form onSubmit={enregistrerModification}>
                      <div className="emissions-form-grid">
                        <div className="emissions-form-field full">
                          <label htmlFor="edit-emission-titre">
                            Titre de l'émission <span>*</span>
                          </label>

                          <input
                            id="edit-emission-titre"
                            value={editTitre}
                            onChange={(e) => {
                              setEditTitre(e.target.value)
                              setEditError("")
                            }}
                            maxLength={255}
                            required
                            disabled={isSavingEdit}
                          />
                        </div>

                        <div className="emissions-form-field">
                          <label htmlFor="edit-emission-source">
                            Source / programme
                          </label>

                          <input
                            id="edit-emission-source"
                            value={editSource}
                            onChange={(e) => setEditSource(e.target.value)}
                            disabled={isSavingEdit}
                            placeholder="Nom du programme ou de la chaîne"
                          />
                        </div>

                        <div className="emissions-form-field">
                          <label htmlFor="edit-emission-date">
                            Date de diffusion
                          </label>

                          <input
                            id="edit-emission-date"
                            type="date"
                            value={editDateDiffusion}
                            onChange={(e) =>
                              setEditDateDiffusion(e.target.value)
                            }
                            disabled={isSavingEdit}
                          />
                        </div>

                        <div className="emissions-form-field full">
                          <label htmlFor="edit-emission-description">
                            Description
                          </label>

                          <textarea
                            id="edit-emission-description"
                            rows={4}
                            value={editDescription}
                            onChange={(e) =>
                              setEditDescription(e.target.value)
                            }
                            disabled={isSavingEdit}
                            placeholder="Description du contenu de l'émission..."
                          />
                        </div>
                      </div>

                      {editError && (
                        <div className="emissions-import-error" role="alert">
                          <AlertCircle size={18} />
                          <span>{editError}</span>
                        </div>
                      )}

                      <div className="emissions-import-actions">
                        <button
                          type="button"
                          className="emissions-cancel-button"
                          onClick={annulerModification}
                          disabled={isSavingEdit}
                        >
                          Annuler
                        </button>

                        <button
                          type="submit"
                          className="emissions-submit-button"
                          disabled={isSavingEdit || !editTitre.trim()}
                        >
                          {isSavingEdit ? (
                            <>
                              <LoaderCircle
                                size={17}
                                className="emissions-spinning"
                              />
                              Enregistrement...
                            </>
                          ) : (
                            <>
                              <Save size={17} />
                              Enregistrer
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* INFORMATIONS */}
                <div className="emission-detail-section">
                  <div className="emission-detail-section-title">
                    <FileText size={18} />
                    <h3>Informations de l'émission</h3>
                  </div>

                  <p className="emission-detail-description">
                    {emissionSelectionnee.description ||
                      "Aucune description disponible."}
                  </p>

                  <div className="emission-detail-info-grid">
                    <div>
                      <span>Source</span>
                      <strong>
                        {emissionSelectionnee.source || "Non renseignée"}
                      </strong>
                    </div>

                    <div>
                      <span>Nom du fichier</span>
                      <strong className="break-word">
                        {emissionSelectionnee.nom_fichier}
                      </strong>
                    </div>

                    <div>
                      <span>Date de diffusion</span>
                      <strong>
                        {formaterDate(emissionSelectionnee.date_diffusion)}
                      </strong>
                    </div>

                    <div>
                      <span>Date d'importation</span>
                      <strong>
                        {formaterDate(emissionSelectionnee.date_creation)}
                      </strong>
                    </div>

                    <div>
                      <span>Durée</span>
                      <strong>
                        {formaterDuree(
                          emissionSelectionnee.duree_secondes
                        )}
                      </strong>
                    </div>

                    <div>
                      <span>État du traitement</span>
                      <strong>
                        <span
                          className={`emission-status-inline ${statutAffiche?.className}`}
                        >
                          {statutAffiche?.label}
                        </span>
                      </strong>
                    </div>

                    {emissionSelectionnee.validation_admin ===
                      "validee" && (
                      <>
                        <div>
                          <span>Validation administrative</span>
                          <strong>Validée</strong>
                        </div>

                        <div>
                          <span>Validée par</span>
                          <strong>
                            {emissionSelectionnee.validee_par_nom ||
                              "Administrateur"}
                          </strong>
                        </div>

                        <div>
                          <span>Date de validation</span>
                          <strong>
                            {formaterDate(
                              emissionSelectionnee.date_validation
                            )}
                          </strong>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* TRANSCRIPTION */}
                <div className="emission-detail-section">
                  <div className="emission-detail-section-title">
                    <Languages size={18} />
                    <h3>Transcription</h3>
                  </div>

                  <div className="emission-transcription-toolbar">
                    <p>
                      {transcriptionTerminee
                        ? `${transcriptionTerminee.segments?.length ?? 0} segment(s) · ${transcriptionTerminee.moteur} · langue ${transcriptionTerminee.langue}`
                        : "Aucune transcription terminée disponible."}
                    </p>

                    {emissionSelectionnee.validation_admin !==
                    "validee" ? (
                      peutValider ? (
                        <button
                          type="button"
                          className="emission-transcribe-button"
                          onClick={validerEmission}
                          disabled={isValidating || isDeleting}
                        >
                          {isValidating ? (
                            <>
                              <LoaderCircle
                                size={16}
                                className="emissions-spinning"
                              />
                              Validation...
                            </>
                          ) : (
                            <>
                              <CheckCircle2 size={16} />
                              Valider cette vidéo
                            </>
                          )}
                        </button>
                      ) : (
                        <span className="emission-status-inline pending">
                          En attente de validation par l'administrateur.
                        </span>
                      )
                    ) : (
                      peutTranscrire && (
                        <button
                          type="button"
                          className="emission-transcribe-button"
                          onClick={demanderTranscription}
                          disabled={
                            isScheduling ||
                            tacheActive ||
                            isDeleting
                          }
                        >
                          {isScheduling || tacheActive ? (
                            <>
                              <LoaderCircle
                                size={16}
                                className="emissions-spinning"
                              />
                              {isScheduling
                                ? "Programmation..."
                                : "Traitement en cours"}
                            </>
                          ) : (
                            <>
                              <RotateCcw size={16} />
                              {transcriptions.length
                                ? "Retranscrire"
                                : "Transcrire la vidéo"}
                            </>
                          )}
                        </button>
                      )
                    )}
                  </div>

                  {/* MESSAGES */}
                  {actionMessage && (
                    <div className="emission-action-message" role="status">
                      {actionMessage}
                    </div>
                  )}

                  {emissionSelectionnee.tache_transcription
                    ?.message_erreur && (
                    <div className="emissions-import-error">
                      <AlertCircle size={17} />
                      <span>
                        {
                          emissionSelectionnee.tache_transcription
                            .message_erreur
                        }
                      </span>
                    </div>
                  )}

                  {/* SEGMENTS */}
                  {isLoadingTranscriptions ? (
                    <div className="emission-transcript-state">
                      <LoaderCircle
                        size={20}
                        className="emissions-spinning"
                      />
                      Chargement de la transcription...
                    </div>
                  ) : transcriptionError ? (
                    <div className="emission-transcript-state error">
                      {transcriptionError}
                    </div>
                  ) : transcriptionTerminee?.segments?.length ? (
                    <div className="emission-segments">
                      {transcriptionTerminee.segments.map((segment) => (
                        <button
                          type="button"
                          className="emission-segment"
                          key={segment.id}
                          onClick={() => allerAuSegment(segment)}
                          title={`Lire à partir de ${formaterHorodatage(segment.debut_ms)}`}
                        >
                          <span className="emission-segment-time">
                            {formaterHorodatage(segment.debut_ms)}
                            <ChevronRight size={13} />
                            {formaterHorodatage(segment.fin_ms)}
                          </span>

                          <span className="emission-segment-text">
                            {segment.texte}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="emission-transcript-state">
                      {emissionSelectionnee.validation_admin !==
                      "validee"
                        ? "La vidéo doit être validée par un administrateur avant de pouvoir lancer une transcription."
                        : tacheActive
                          ? "La transcription est en attente ou en cours. Cette fiche sera actualisée automatiquement."
                          : peutTranscrire
                            ? "Les segments de transcription apparaîtront ici après le traitement de la vidéo."
                            : "Aucune transcription n'est encore disponible pour cette émission."}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* ACTIONS */}
            <footer className="emission-detail-footer">
              <span>Archive audiovisuelle · ORTM</span>

              <div className="emission-detail-footer-actions">
                {estArchiviste && (
                  <button
                    type="button"
                    className="emissions-cancel-button"
                    onClick={
                      showEditForm
                        ? annulerModification
                        : ouvrirFormulaireModification
                    }
                    disabled={
                      isDeleting ||
                      isScheduling ||
                      isValidating ||
                      isSavingEdit
                    }
                  >
                    <Pencil size={17} />
                    {showEditForm ? "Fermer la modification" : "Modifier"}
                  </button>
                )}

                {peutSupprimer && (
                  <button
                    type="button"
                    className="emissions-delete-button"
                    onClick={supprimerEmission}
                    disabled={
                      isDeleting ||
                      isScheduling ||
                      isValidating ||
                      tacheActive
                    }
                    title={
                      tacheActive
                        ? "Impossible de supprimer une émission en cours de traitement"
                        : "Supprimer définitivement cette émission"
                    }
                  >
                    {isDeleting ? (
                      <>
                        <LoaderCircle
                          size={17}
                          className="emissions-spinning"
                        />
                        Suppression...
                      </>
                    ) : (
                      <>
                        <Trash2 size={17} />
                        Supprimer définitivement
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  className="emissions-cancel-button"
                  onClick={fermerDetails}
                  disabled={isDeleting || isValidating || isSavingEdit}
                >
                  Fermer
                </button>
              </div>
            </footer>
          </section>
        </div>
      )}
    </div>
  )
}

export default EmissionsPage
