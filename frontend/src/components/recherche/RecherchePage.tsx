
import { useEffect, useState } from "react"
import {
  Search,
  Video,
  Clock,
  LoaderCircle,
  AlertCircle,
  FileSearch,
  ArrowUpRight,
  Mic2,
  Archive,
  X,
} from "lucide-react"
import "./RecherchePage.css"

interface TacheTranscriptionRecherche {
  id: string
  statut: string
  tentatives: number
  max_tentatives: number
  message_erreur: string
  date_creation: string
  date_debut: string | null
  date_fin: string | null
}

export interface EmissionRecherche {
  id: string
  titre: string
  description: string | null
  source: string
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
  tache_transcription: TacheTranscriptionRecherche | null
  date_creation: string
  date_modification?: string
}

export interface ResultatRechercheTranscription {
  segment_id: string
  texte: string
  debut_ms: number
  fin_ms: number
  locuteur: string | null
  emission: EmissionRecherche
}

interface RecherchePageProps {
  onResultatClick: (resultat: ResultatRechercheTranscription) => void
  requeteInitiale?: string
}

const API_URL = "http://localhost:8000/api/transcriptions/recherche/"
const MEDIA_BASE_URL = "http://localhost:8000"

function mediaUrl(url: string | null | undefined) {
  if (!url) return ""

  if (/^https?:\/\//i.test(url)) {
    return url
  }

  return `${MEDIA_BASE_URL}${url.startsWith("/") ? "" : "/"}${url}`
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

function RecherchePage({
  onResultatClick,
  requeteInitiale = "",
}: RecherchePageProps) {
  const [search, setSearch] = useState(requeteInitiale)
  const [resultats, setResultats] = useState<ResultatRechercheTranscription[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [erreur, setErreur] = useState("")
  const [rechercheEffectuee, setRechercheEffectuee] = useState(false)

  useEffect(() => {
    const terme = search.trim()

    if (terme.length < 2) {
      setResultats([])
      setErreur("")
      setRechercheEffectuee(false)
      setIsSearching(false)
      return
    }

    const controleur = new AbortController()

    const delai = window.setTimeout(async () => {
      setIsSearching(true)
      setErreur("")
      setRechercheEffectuee(false)

      try {
        const response = await fetch(
          `${API_URL}?q=${encodeURIComponent(terme)}`,
          {
            method: "GET",
            credentials: "include",
            signal: controleur.signal,
          }
        )

        const data = await response.json().catch(() => ({}))

        if (!response.ok) {
          throw new Error(extraireErreur(data))
        }

        setResultats(
          Array.isArray(data.results) ? data.results : []
        )

        setRechercheEffectuee(true)
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return
        }

        setResultats([])
        setErreur(
          err instanceof Error
            ? err.message
            : "Impossible de rechercher dans les transcriptions."
        )
      } finally {
        if (!controleur.signal.aborted) {
          setIsSearching(false)
        }
      }
    }, 500)

    return () => {
      window.clearTimeout(delai)
      controleur.abort()
    }
  }, [search])

  const viderRecherche = () => {
    setSearch("")
    setResultats([])
    setErreur("")
    setRechercheEffectuee(false)
  }

  return (
    <div className="archive-search-page">
      {/* Présentation de la recherche */}
      <section className="archive-search-intro">
        <div className="archive-search-intro-text">
          <span className="archive-search-eyebrow">
            <Archive size={14} />
            ARCHIVES AUDIOVISUELLES · ORTM ANOSY
          </span>

          <h2>
            Recherche dans les archives
          </h2>

          <p>
            Retrouvez rapidement un mot, une information ou un passage
            précis dans les émissions archivées grâce à leurs transcriptions.
          </p>
        </div>
      </section>

      {/* Barre de recherche */}
      <section className="archive-search-main">
        <div className="archive-search-box">
          <Search size={22} className="archive-search-icon" />

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un mot, une phrase, un sujet..."
            aria-label="Rechercher dans les transcriptions"
          />

          {search && (
            <button
              type="button"
              className="archive-search-clear"
              onClick={viderRecherche}
              aria-label="Effacer la recherche"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <p className="archive-search-hint">
          Recherche dans le contenu textuel des émissions transcrites.
        </p>
      </section>

      {/* Résultats */}
      <section className="archive-search-results-section">
        <div className="archive-search-results-header">
          <div>
            <span className="archive-search-section-label">
              EXPLORATION DES ARCHIVES
            </span>

            <h3>
              {search.trim().length >= 2
                ? "Résultats de recherche"
                : "Retrouver un contenu"}
            </h3>
          </div>

          {rechercheEffectuee && !erreur && (
            <div className="archive-search-count">
              <FileSearch size={15} />
              {resultats.length} passage(s)
            </div>
          )}
        </div>

        {search.trim().length < 2 ? (
          <div className="archive-search-empty">
            <div className="archive-search-empty-icon">
              <Search size={28} />
            </div>

            <h4>Commencez votre recherche</h4>

            <p>
              Entrez au moins deux caractères pour rechercher dans
              les paroles et les contenus transcrits des émissions.
            </p>
          </div>
        ) : isSearching ? (
          <div className="archive-search-state">
            <LoaderCircle size={25} className="archive-search-spinner" />
            <span>Recherche dans les archives audiovisuelles...</span>
          </div>
        ) : erreur ? (
          <div className="archive-search-state archive-search-error">
            <AlertCircle size={22} />
            <span>{erreur}</span>
          </div>
        ) : rechercheEffectuee && resultats.length === 0 ? (
          <div className="archive-search-empty">
            <div className="archive-search-empty-icon">
              <FileSearch size={28} />
            </div>

            <h4>Aucun passage retrouvé</h4>

            <p>
              Aucun passage ne correspond à « {search.trim()} ».
              Essayez un autre mot-clé.
            </p>
          </div>
        ) : rechercheEffectuee ? (
          <div className="archive-search-list">
            {resultats.map((resultat) => (
              <button
                type="button"
                key={resultat.segment_id}
                className="archive-search-result-card"
                onClick={() => onResultatClick(resultat)}
              >
                {/* Miniature */}
                <div className="archive-search-result-thumbnail">
                  {resultat.emission.url_miniature ? (
                    <img
                      src={mediaUrl(resultat.emission.url_miniature)}
                      alt=""
                      loading="lazy"
                    />
                  ) : (
                    <div className="archive-search-thumbnail-fallback">
                      <Video size={25} />
                    </div>
                  )}

                  <span className="archive-search-result-time">
                    <Clock size={12} />
                    {formaterHorodatage(resultat.debut_ms)}
                  </span>
                </div>

                {/* Contenu */}
                <div className="archive-search-result-content">
                  <div className="archive-search-result-top">
                    <span className="archive-search-result-category">
                      <Video size={14} />
                      ÉMISSION ARCHIVÉE
                    </span>

                    <ArrowUpRight
                      size={17}
                      className="archive-search-result-arrow"
                    />
                  </div>

                  <h4>{resultat.emission.titre}</h4>

                  <p className="archive-search-result-excerpt">
                    {resultat.texte}
                  </p>

                  <div className="archive-search-result-footer">
                    {resultat.emission.source && (
                      <span className="archive-search-source">
                        <Archive size={13} />
                        {resultat.emission.source}
                      </span>
                    )}

                    {resultat.locuteur && (
                      <span className="archive-search-speaker">
                        <Mic2 size={13} />
                        {resultat.locuteur}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  )
}

export default RecherchePage
