
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react"
import {
  ArrowRight,
  Calendar,
  CircleCheck,
  Clapperboard,
  Clock,
  Eye,
  EyeOff,
  Captions,
  Hourglass,
  LayoutDashboard,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  Menu,
  Play,
  Search,
  TriangleAlert,
  UserRound,
  Users,
  Video,
} from "lucide-react"

import EmissionsPage from "./components/emissions/EmissionsPage"
import RecherchePage, {
  type ResultatRechercheTranscription,
} from "./components/recherche/RecherchePage"
import AssistantFlottant from "./components/resumes/AssistantFlottant"
import GestionUtilisateursPage from "./components/administration/GestionUtilisateursPage"
import NotificationsAdmin from "./components/administration/NotificationsAdmin"

import logoOrtm from "./assets/logo-ortm.png"

import "./App.css"

const API_URL = "http://localhost:8000/api/auth"
const EMISSIONS_API_URL = "http://localhost:8000/api/emissions/"
const MEDIA_BASE_URL = "http://localhost:8000"
const TRANSCRIPTIONS_STATS_API_URL =
  "http://localhost:8000/api/transcriptions/stats/"

const SIDEBAR_STORAGE_KEY = "archive-emission-sidebar-reduit"

interface EmissionRecente {
  id: string
  titre: string
  categorie?: string
  date_diffusion: string | null
  date_creation: string
  url_miniature: string | null
  statut: string
  validation_admin: string
  tache_transcription: { statut: string } | null
}

function mediaUrl(url: string | null | undefined) {
  if (!url) return ""
  if (/^https?:\/\//i.test(url)) return url

  return `${MEDIA_BASE_URL}${url.startsWith("/") ? "" : "/"}${url}`
}

function formaterDate(valeur: string | null | undefined) {
  if (!valeur) return "—"

  const date = new Date(valeur)
  if (Number.isNaN(date.getTime())) return "—"

  return date.toLocaleDateString("fr-FR")
}

function estPetitEcran() {
  return window.matchMedia("(max-width: 1023px)").matches
}

function statutEmission(emission: EmissionRecente): {
  label: string
  classe: string
  icone: ReactNode
} {
  if (emission.validation_admin !== "validee") {
    return {
      label: "En attente de validation",
      classe: "pending",
      icone: <Clock size={15} />,
    }
  }

  switch (emission.tache_transcription?.statut || emission.statut) {
    case "terminee":
      return {
        label: "Traitée",
        classe: "completed",
        icone: <CircleCheck size={15} />,
      }
    case "en_cours":
    case "en_traitement":
      return {
        label: "En cours",
        classe: "processing",
        icone: <LoaderCircle size={15} className="spin" />,
      }
    case "erreur":
      return {
        label: "Erreur",
        classe: "failed",
        icone: <TriangleAlert size={15} />,
      }
    default:
      return {
        label: "En attente",
        classe: "pending",
        icone: <Clock size={15} />,
      }
  }
}

type ActivePage =
  | "dashboard"
  | "emissions"
  | "recherche"
  | "utilisateurs"

type RoleUtilisateur =
  | "administrateur"
  | "archiviste"
  | "utilisateur"

interface UtilisateurConnecte {
  id?: number
  username: string
  is_superuser: boolean
  role: RoleUtilisateur
}

function App() {
  // ============================================================
  // AUTHENTIFICATION
  // ============================================================

  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isSuperuser, setIsSuperuser] = useState(false)

  const [roleUtilisateur, setRoleUtilisateur] =
    useState<RoleUtilisateur>("utilisateur")

  const [username, setUsername] = useState("")

  const [activePage, setActivePage] =
    useState<ActivePage>("dashboard")

  // ============================================================
  // STATISTIQUES
  // ============================================================

  const [nombreEmissions, setNombreEmissions] = useState(0)
  const [nombreTranscriptions, setNombreTranscriptions] = useState(0)

  // ============================================================
  // SESSION
  // ============================================================

  const [loadingSession, setLoadingSession] = useState(true)

  // ============================================================
  // FORMULAIRE DE CONNEXION
  // ============================================================

  const [loginUsername, setLoginUsername] = useState("")
  const [loginPassword, setLoginPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError] = useState("")
  const [success, setSuccess] = useState("")

  // ============================================================
  // NAVIGATION DEPUIS LA RECHERCHE
  // ============================================================

  const [passageAouvrir, setPassageAouvrir] =
    useState<ResultatRechercheTranscription | null>(null)

  // ============================================================
  // RECHERCHE DEPUIS L'ENTETE
  // ============================================================

  const [rechercheEntete, setRechercheEntete] = useState("")
  const [requeteRecherche, setRequeteRecherche] = useState("")
  const [rechercheCle, setRechercheCle] = useState(0)

  // ============================================================
  // TABLEAU DE BORD
  // ============================================================

  const [nombreUtilisateurs, setNombreUtilisateurs] = useState(0)
  const [nombreEnAttente, setNombreEnAttente] = useState(0)
  const [erreurStats, setErreurStats] = useState("")
  const [emissionsRecentes, setEmissionsRecentes] = useState<
    EmissionRecente[]
  >([])
  const [chargementStats, setChargementStats] = useState(true)
  const [emissionAouvrirId, setEmissionAouvrirId] = useState<string | null>(
    null
  )

  // ============================================================
  // SIDEBAR (HAMBURGER)
  // ============================================================

  const [sidebarReduit, setSidebarReduit] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1"
    } catch {
      return false
    }
  })
  const [menuMobileOuvert, setMenuMobileOuvert] = useState(false)

  const basculerMenu = useCallback(() => {
    if (estPetitEcran()) {
      setMenuMobileOuvert((ouvert) => !ouvert)
      return
    }

    setSidebarReduit((reduit) => {
      const suivant = !reduit

      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, suivant ? "1" : "0")
      } catch {
        // stockage indisponible : l'état reste en mémoire
      }

      return suivant
    })
  }, [])

  useEffect(() => {
    function surTouche(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuMobileOuvert(false)
    }

    function surRedimension() {
      if (!estPetitEcran()) setMenuMobileOuvert(false)
    }

    window.addEventListener("keydown", surTouche)
    window.addEventListener("resize", surRedimension)

    return () => {
      window.removeEventListener("keydown", surTouche)
      window.removeEventListener("resize", surRedimension)
    }
  }, [])

  // ============================================================
  // VERIFICATION SESSION
  // ============================================================

  useEffect(() => {
    verifierSession()
  }, [])

  async function verifierSession() {
    try {
      const response = await fetch(`${API_URL}/me/`, {
        credentials: "include",
      })

      if (response.ok) {
        const data = await response.json()
        const user: UtilisateurConnecte | undefined = data.user

        if (!data.authenticated || !user) {
          setIsAuthenticated(false)
          return
        }

        setIsAuthenticated(true)
        setIsSuperuser(user.is_superuser ?? false)
        setUsername(user.username ?? "")
        setRoleUtilisateur(user.role ?? "utilisateur")
        setActivePage("dashboard")
      } else {
        setIsAuthenticated(false)
      }
    } catch (error) {
      console.error("Erreur de vérification de session :", error)
      setIsAuthenticated(false)
    } finally {
      setLoadingSession(false)
    }
  }

  useEffect(() => {
    if (
      isAuthenticated &&
      activePage === "utilisateurs" &&
      !(roleUtilisateur === "administrateur" && isSuperuser)
    ) {
      setActivePage("dashboard")
    }
  }, [isAuthenticated, activePage, roleUtilisateur, isSuperuser])

  // ============================================================
  // STATISTIQUES
  // ============================================================

  useEffect(() => {
    if (isAuthenticated && activePage === "dashboard") {
      chargerStatistiques()
    }
  }, [isAuthenticated, activePage, roleUtilisateur, isSuperuser])

  async function chargerStatistiques() {
    setChargementStats(true)
    setErreurStats("")

    try {
      const administrateur =
        roleUtilisateur === "administrateur" && isSuperuser

      const [
        emissionsResponse,
        transcriptionsResponse,
        utilisateursResponse,
      ] = await Promise.all([
        fetch(EMISSIONS_API_URL, {
          credentials: "include",
        }),
        fetch(TRANSCRIPTIONS_STATS_API_URL, {
          credentials: "include",
        }),
        administrateur
          ? fetch(`${API_URL}/users/`, {
              credentials: "include",
            })
          : Promise.resolve(null),
      ])

      if (!emissionsResponse.ok) {
        setErreurStats(
          "Les indicateurs du tableau de bord n'ont pas pu être chargés."
        )
      } else {
        const emissionsData = await emissionsResponse.json()

        const liste: EmissionRecente[] = Array.isArray(emissionsData)
          ? emissionsData
          : Array.isArray(emissionsData.results)
            ? emissionsData.results
            : []

        setNombreEmissions(
          typeof emissionsData?.count === "number"
            ? emissionsData.count
            : liste.length
        )
        setNombreEnAttente(
          liste.filter((item) => item.validation_admin !== "validee").length
        )

        setEmissionsRecentes(
          [...liste]
            .sort(
              (a, b) =>
                new Date(b.date_creation).getTime() -
                new Date(a.date_creation).getTime()
            )
            .slice(0, 4)
        )
      }

      if (transcriptionsResponse.ok) {
        const transcriptionsData =
          await transcriptionsResponse.json()

        setNombreTranscriptions(
          transcriptionsData.total ??
            transcriptionsData.nombre ??
            transcriptionsData.count ??
            0
        )
      }

      if (utilisateursResponse && utilisateursResponse.ok) {
        const utilisateursData = await utilisateursResponse.json()

        const utilisateurs: unknown[] = Array.isArray(utilisateursData)
          ? utilisateursData
          : Array.isArray(utilisateursData.results)
            ? utilisateursData.results
            : []

        setNombreUtilisateurs(utilisateurs.length)
      }
    } catch (error) {
      console.error("Erreur de chargement des statistiques :", error)
      setErreurStats(
        "Les indicateurs du tableau de bord n'ont pas pu être chargés."
      )
    } finally {
      setChargementStats(false)
    }
  }

  // ============================================================
  // CSRF
  // ============================================================

  async function obtenirCSRFToken(): Promise<string | undefined> {
    try {
      await fetch(`${API_URL}/csrf/`, {
        credentials: "include",
      })

      return document.cookie
        .split("; ")
        .find((row) => row.startsWith("csrftoken="))
        ?.split("=")[1]
    } catch (error) {
      console.error("Erreur CSRF :", error)
      return undefined
    }
  }

  // ============================================================
  // CONNEXION
  // ============================================================

  async function handleLogin(e: FormEvent) {
    e.preventDefault()

    setLoginError("")
    setSuccess("")
    setLoginLoading(true)

    try {
      const csrfToken = await obtenirCSRFToken()

      const response = await fetch(`${API_URL}/login/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken
            ? { "X-CSRFToken": csrfToken }
            : {}),
        },
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        setLoginError(
          data.error ||
            data.detail ||
            data.message ||
            "Identifiants incorrects."
        )
        return
      }

      const user: UtilisateurConnecte | undefined = data.user

      if (!user) {
        setLoginError("Les informations du compte sont invalides.")
        return
      }

      setIsAuthenticated(true)
      setIsSuperuser(user.is_superuser ?? false)
      setUsername(user.username ?? loginUsername)
      setRoleUtilisateur(user.role ?? "utilisateur")

      setActivePage("dashboard")
      setPassageAouvrir(null)

      setLoginPassword("")
      setLoginError("")
    } catch (error) {
      console.error("Erreur de connexion :", error)
      setLoginError("Impossible de contacter le serveur.")
    } finally {
      setLoginLoading(false)
    }
  }

  // ============================================================
  // DECONNEXION
  // ============================================================

  async function handleLogout() {
    try {
      const csrfToken = await obtenirCSRFToken()

      await fetch(`${API_URL}/logout/`, {
        method: "POST",
        credentials: "include",
        headers: {
          ...(csrfToken
            ? { "X-CSRFToken": csrfToken }
            : {}),
        },
      })
    } catch (error) {
      console.error("Erreur de déconnexion :", error)
    }

    setIsAuthenticated(false)
    setIsSuperuser(false)
    setRoleUtilisateur("utilisateur")

    setUsername("")
    setActivePage("dashboard")

    setNombreEmissions(0)
    setNombreTranscriptions(0)
    setNombreUtilisateurs(0)
    setNombreEnAttente(0)
    setErreurStats("")
    setEmissionsRecentes([])
    setEmissionAouvrirId(null)
    setMenuMobileOuvert(false)

    setLoginUsername("")
    setLoginPassword("")
    setLoginError("")
    setSuccess("")

    setPassageAouvrir(null)
  }

  // ============================================================
  // AUTORISATIONS DE NAVIGATION
  // ============================================================

  const peutGererUtilisateurs =
    roleUtilisateur === "administrateur" && isSuperuser

  const peutVoirEmissions = true
  const peutVoirRecherche = true

  // ============================================================
  // CHARGEMENT
  // ============================================================

  if (loadingSession) {
    return (
      <div className="app-loading">
        <img
          className="app-loading-logo"
          src={logoOrtm}
          alt="ORTM"
        />

        <div className="app-loading-spinner" />

        <p>ARCHIVE ÉMISSION</p>
        <span>ORTM · ANOSY</span>
      </div>
    )
  }

  // ============================================================
  // APPLICATION CONNECTEE
  // ============================================================

  if (isAuthenticated) {
    // Empêche l'accès à une page interdite par navigation d'état
    const libelleRole =
      roleUtilisateur === "administrateur"
        ? "Administrateur"
        : roleUtilisateur === "archiviste"
          ? "Archiviste"
          : "Utilisateur"

    const classeLayout = [
      "app-layout",
      sidebarReduit ? "sidebar-reduit" : "",
      menuMobileOuvert ? "menu-mobile-ouvert" : "",
    ]
      .filter(Boolean)
      .join(" ")

    function allerA(page: ActivePage) {
      if (page === "emissions") setPassageAouvrir(null)
      if (page !== "emissions") setEmissionAouvrirId(null)
      setActivePage(page)
      setMenuMobileOuvert(false)
    }

    function ouvrirEmissionDepuisTableau(id: string) {
      setPassageAouvrir(null)
      setEmissionAouvrirId(id)
      setActivePage("emissions")
      setMenuMobileOuvert(false)
    }

    function lancerRechercheEntete(e: FormEvent) {
      e.preventDefault()

      const terme = rechercheEntete.trim()
      if (!terme) return

      setRequeteRecherche(terme)
      setRechercheCle((cle) => cle + 1)
      setActivePage("recherche")
      setMenuMobileOuvert(false)
    }

    const liens: {
      page: ActivePage
      libelle: string
      icone: ReactNode
      visible: boolean
    }[] = [
      {
        page: "dashboard",
        libelle: "Tableau de bord",
        icone: <LayoutDashboard size={22} strokeWidth={2.2} />,
        visible: true,
      },
      {
        page: "emissions",
        libelle: "Émissions",
        icone: <Clapperboard size={22} strokeWidth={2.2} />,
        visible: peutVoirEmissions,
      },
      {
        page: "recherche",
        libelle: "Recherche",
        icone: <Search size={22} strokeWidth={2.2} />,
        visible: peutVoirRecherche,
      },
      {
        page: "utilisateurs",
        libelle: "Gestion utilisateurs",
        icone: <Users size={22} strokeWidth={2.2} />,
        visible: peutGererUtilisateurs,
      },
    ]

    return (
      <div className={classeLayout}>
        {/* FOND ASSOMBRI (MOBILE) */}

        <div
          className="sidebar-overlay"
          onClick={() => setMenuMobileOuvert(false)}
          aria-hidden="true"
        />

        {/* SIDEBAR */}

        <aside className="sidebar" id="sidebar" aria-label="Navigation principale">
          <div className="sidebar-top">
            <button
              type="button"
              className="hamburger"
              onClick={basculerMenu}
              aria-label="Ouvrir ou fermer le menu"
              aria-expanded={
                estPetitEcran() ? menuMobileOuvert : !sidebarReduit
              }
              aria-controls="sidebar"
              title="Menu"
            >
              <Menu size={22} />
            </button>
          </div>

          <div className="sidebar-brand">
            <img
              className="sidebar-logo"
              src={logoOrtm}
              alt="ORTM"
            />

            <div className="sidebar-brand-text">
              <h1>Archive Émission</h1>
              <span>ORTM Anosy</span>
            </div>
          </div>

          <div className="sidebar-divider" />

          <nav className="sidebar-nav">
            {liens
              .filter((lien) => lien.visible)
              .map((lien) => (
                <button
                  key={lien.page}
                  type="button"
                  className={`sidebar-link ${
                    activePage === lien.page ? "active" : ""
                  }`}
                  onClick={() => allerA(lien.page)}
                  title={lien.libelle}
                  aria-current={
                    activePage === lien.page ? "page" : undefined
                  }
                >
                  {lien.icone}
                  <span className="sidebar-label">
                    {lien.libelle}
                  </span>
                </button>
              ))}
          </nav>

          <div className="sidebar-bottom">
            <div className="sidebar-divider" />

            <button
              type="button"
              className="sidebar-link logout"
              onClick={handleLogout}
              title="Déconnexion"
            >
              <LogOut size={22} strokeWidth={2.2} />
              <span className="sidebar-label">Déconnexion</span>
            </button>
          </div>

          <span className="sidebar-deco sidebar-deco-rose" />
          <span className="sidebar-deco sidebar-deco-vert" />
        </aside>

        {/* CONTENU PRINCIPAL */}

        <main className="main-content">
          {/* HEADER */}

          <header className="main-header">
            <button
              type="button"
              className="hamburger header-menu-btn"
              onClick={basculerMenu}
              aria-label="Ouvrir le menu"
              aria-expanded={menuMobileOuvert}
              aria-controls="sidebar"
            >
              <Menu size={22} />
            </button>

            {activePage !== "dashboard" && (
              <form
                className="header-search"
                onSubmit={lancerRechercheEntete}
                role="search"
              >
                <Search size={19} strokeWidth={2.2} />

                <input
                  type="search"
                  placeholder="Rechercher une émission..."
                  value={rechercheEntete}
                  onChange={(e) => setRechercheEntete(e.target.value)}
                  aria-label="Rechercher dans les archives"
                />
              </form>
            )}

            <div className="header-actions">
            {peutGererUtilisateurs && (
              <NotificationsAdmin
                onOuvrirEmission={ouvrirEmissionDepuisTableau}
              />
            )}

            <div className="header-user">
              <div className="header-user-avatar">
                <UserRound size={19} />
              </div>

              <div className="header-user-info">
                <strong>{username}</strong>
                <span>{libelleRole}</span>
              </div>

              <button
                type="button"
                className="header-logout"
                onClick={handleLogout}
                title="Déconnexion"
                aria-label="Déconnexion"
              >
                <LogOut size={18} />
              </button>
            </div>
            </div>
          </header>

          {/* DASHBOARD */}

          {activePage === "dashboard" && (
            <div className="dashboard-content">
              <section className="dashboard-hero">
                <div>
                  <h2>Bonjour, {username} !</h2>
                  <p>Bienvenue sur Archive Émission · ORTM Anosy</p>
                </div>

                <p className="dashboard-slogan">
                  La mémoire audiovisuelle
                  <br />
                  de Madagascar.
                </p>
              </section>

              {/* STATISTIQUES */}

              {erreurStats && (
                <p className="dashboard-alert" role="alert">
                  <TriangleAlert size={16} />
                  {erreurStats}
                </p>
              )}

              <section className="dashboard-stats">
                <div className="dashboard-stat-card">
                  <div className="dashboard-stat-icon rouge">
                    <Clapperboard size={28} strokeWidth={2.2} />
                  </div>

                  <div className="dashboard-stat-info">
                    <strong>{nombreEmissions.toLocaleString("fr-FR")}</strong>
                    <span>Émissions</span>
                  </div>
                </div>

                {peutGererUtilisateurs && (
                  <div className="dashboard-stat-card">
                    <div className="dashboard-stat-icon vert">
                      <Users size={28} strokeWidth={2.2} />
                    </div>

                    <div className="dashboard-stat-info">
                      <strong>{nombreUtilisateurs.toLocaleString("fr-FR")}</strong>
                      <span>Utilisateurs</span>
                    </div>
                  </div>
                )}

                <div className="dashboard-stat-card">
                  <div className="dashboard-stat-icon orange">
                    <Captions size={28} strokeWidth={2.1} />
                  </div>

                  <div className="dashboard-stat-info">
                    <strong>{nombreTranscriptions.toLocaleString("fr-FR")}</strong>
                    <span>Transcriptions</span>
                  </div>
                </div>

                {(peutGererUtilisateurs ||
                  roleUtilisateur === "archiviste") && (
                  <div className="dashboard-stat-card">
                    <div className="dashboard-stat-icon attente">
                      <Hourglass size={28} strokeWidth={2.2} />
                    </div>

                    <div className="dashboard-stat-info">
                      <strong>
                        {nombreEnAttente.toLocaleString("fr-FR")}
                      </strong>
                      <span>En attente</span>
                    </div>
                  </div>
                )}
              </section>

              {/* DERNIERES EMISSIONS */}

              <section className="dashboard-panel">
                <div className="dashboard-panel-head">
                  <h3>Dernières émissions</h3>

                  <button
                    type="button"
                    className="dashboard-link"
                    onClick={() => allerA("emissions")}
                  >
                    Voir toutes
                    <ArrowRight size={18} />
                  </button>
                </div>

                {chargementStats ? (
                  <p className="dashboard-empty">Chargement...</p>
                ) : emissionsRecentes.length === 0 ? (
                  <p className="dashboard-empty">
                    Aucune émission archivée pour le moment.
                  </p>
                ) : (
                  <ul className="dashboard-list">
                    {emissionsRecentes.map((emission) => {
                      const statut = statutEmission(emission)
                      const miniature = mediaUrl(emission.url_miniature)

                      return (
                        <li key={emission.id} className="dashboard-row">
                          <button
                            type="button"
                            className="dashboard-row-main"
                            onClick={() =>
                              ouvrirEmissionDepuisTableau(emission.id)
                            }
                          >
                            <div className="dashboard-thumb">
                              {miniature ? (
                                <img src={miniature} alt="" loading="lazy" />
                              ) : (
                                <Video size={20} strokeWidth={2.2} />
                              )}
                              <span className="dashboard-thumb-play">
                                <Play size={14} />
                              </span>
                            </div>

                            <div className="dashboard-row-info">
                              <strong>{emission.titre}</strong>

                              <div className="dashboard-row-meta">
                                <span>
                                  <Calendar size={15} strokeWidth={2.2} />
                                  {formaterDate(
                                    emission.date_diffusion ||
                                      emission.date_creation
                                  )}
                                </span>

                                <span className={`statut-badge ${statut.classe}`}>
                                  {statut.icone}
                                  {statut.label}
                                </span>
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            className="dashboard-play"
                            onClick={() =>
                              ouvrirEmissionDepuisTableau(emission.id)
                            }
                            aria-label={`Ouvrir ${emission.titre}`}
                            title="Ouvrir l'émission"
                          >
                            <Play size={18} />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}

          {/* EMISSIONS */}

          {activePage === "emissions" && (
            <EmissionsPage
              isSuperuser={isSuperuser}
              roleUtilisateur={roleUtilisateur}
              resultatAouvrir={passageAouvrir}
              onResultatTraite={() => setPassageAouvrir(null)}
              emissionAouvrirId={emissionAouvrirId}
              onEmissionOuverte={() => setEmissionAouvrirId(null)}
            />
          )}

          {/* RECHERCHE */}

          {activePage === "recherche" && (
            <RecherchePage
              key={rechercheCle}
              requeteInitiale={requeteRecherche}
              onResultatClick={(resultat) => {
                setPassageAouvrir(resultat)
                setActivePage("emissions")
              }}
            />
          )}

          {/* GESTION UTILISATEURS : ADMIN UNIQUEMENT */}

          {activePage === "utilisateurs" &&
            peutGererUtilisateurs && <GestionUtilisateursPage />}

          {/* ASSISTANT IA */}

          <AssistantFlottant />
        </main>
      </div>
    )
  }

  // ============================================================
  // PAGE DE CONNEXION
  // ============================================================

  return (
    <div className="login-page">
      <div className="login-card">
        {/* DECOR */}

        <span className="login-circle login-circle-grand" />
        <span className="login-circle login-circle-petit" />
        <span className="login-circle login-circle-vert" />
        <span className="login-circle login-circle-bord" />

        {/* PANNEAU PRESENTATION */}

        <div className="login-brand-panel">
          <span className="login-kicker">ORTM · ANOSY</span>
          <h1>BIENVENUE</h1>
          <h2>ARCHIVE ÉMISSION</h2>
          <p>
            La mémoire audiovisuelle de Madagascar.
            <br />
            ORTM · Anosy.
          </p>
        </div>

        {/* PANNEAU CONNEXION */}

        <div className="login-form-panel">
          <img
            className="login-logo"
            src={logoOrtm}
            alt="ORTM"
          />

          <h2>Se connecter</h2>
          <p className="login-subtitle">
            Accédez aux archives avec votre compte.
          </p>

          <form onSubmit={handleLogin} className="login-form">
            <div className="login-input-wrapper">
              <UserRound size={18} />

              <input
                id="login-username"
                type="text"
                placeholder="Nom d'utilisateur"
                aria-label="Nom d'utilisateur"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                required
                autoComplete="username"
              />
            </div>

            <div className="login-input-wrapper">
              <LockKeyhole size={18} />

              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                placeholder="Mot de passe"
                aria-label="Mot de passe"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                required
                autoComplete="current-password"
              />

              <button
                type="button"
                className="login-password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                title={
                  showPassword
                    ? "Masquer le mot de passe"
                    : "Afficher le mot de passe"
                }
              >
                {showPassword ? (
                  <EyeOff size={17} />
                ) : (
                  <Eye size={17} />
                )}
                <span>{showPassword ? "MASQUER" : "AFFICHER"}</span>
              </button>
            </div>

            {loginError && (
              <div className="login-error" role="alert">
                {loginError}
              </div>
            )}

            {success && <div className="login-success">{success}</div>}

            <button
              type="submit"
              className="login-submit"
              disabled={loginLoading}
            >
              {loginLoading ? (
                <>
                  <LoaderCircle size={18} className="spin" />
                  <span>Connexion en cours...</span>
                </>
              ) : (
                <>
                  <span>Se connecter</span>
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>

          <p className="login-footer">
            ORTM · ANOSY <i>·</i> ARCHIVE ÉMISSION
          </p>
        </div>
      </div>
    </div>
  )
}

export default App
