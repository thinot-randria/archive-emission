
import { useEffect, useState, type FormEvent } from "react"
import {
  Archive,
  Video,
  AudioLines,
  BrainCircuit,
  Search,
  UserRound,
  LockKeyhole,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  LogOut,
  LayoutDashboard,
  Users,
} from "lucide-react"

import EmissionsPage from "./components/emissions/EmissionsPage"
import RecherchePage, {
  type ResultatRechercheTranscription,
} from "./components/recherche/RecherchePage"
import AssistantFlottant from "./components/resumes/AssistantFlottant"
import GestionUtilisateursPage from "./components/administration/GestionUtilisateursPage"

import "./App.css"

const API_URL = "http://localhost:8000/api/auth"
const EMISSIONS_API_URL = "http://localhost:8000/api/emissions/"
const TRANSCRIPTIONS_STATS_API_URL =
  "http://localhost:8000/api/transcriptions/stats/"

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

  // ============================================================
  // STATISTIQUES
  // ============================================================

  useEffect(() => {
    if (isAuthenticated) {
      chargerStatistiques()
    }
  }, [isAuthenticated])

  async function chargerStatistiques() {
    try {
      const [emissionsResponse, transcriptionsResponse] =
        await Promise.all([
          fetch(EMISSIONS_API_URL, {
            credentials: "include",
          }),
          fetch(TRANSCRIPTIONS_STATS_API_URL, {
            credentials: "include",
          }),
        ])

      if (emissionsResponse.ok) {
        const emissionsData = await emissionsResponse.json()

        if (Array.isArray(emissionsData)) {
          setNombreEmissions(emissionsData.length)
        } else if (Array.isArray(emissionsData.results)) {
          setNombreEmissions(emissionsData.results.length)
        }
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
    } catch (error) {
      console.error("Erreur de chargement des statistiques :", error)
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
        <div className="app-loading-logo">
          <Archive size={28} />
        </div>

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
    if (
      activePage === "utilisateurs" &&
      !peutGererUtilisateurs
    ) {
      setActivePage("dashboard")
    }

    return (
      <div className="app-layout">
        {/* SIDEBAR */}

        <aside className="sidebar">
          <div className="sidebar-brand">
            <div className="sidebar-logo">
              <Archive size={23} />
            </div>

            <div className="sidebar-brand-text">
              <h1>ARCHIVE ÉMISSION</h1>
              <span>ORTM · ANOSY</span>
            </div>
          </div>

          <div className="sidebar-divider" />

          <nav className="sidebar-nav">
            <span className="sidebar-nav-label">
              MENU PRINCIPAL
            </span>

            {/* DASHBOARD */}

            <button
              className={`sidebar-link ${
                activePage === "dashboard" ? "active" : ""
              }`}
              onClick={() => setActivePage("dashboard")}
            >
              <LayoutDashboard size={18} />
              <span>Dashboard</span>
            </button>

            {/* EMISSIONS */}

            {peutVoirEmissions && (
              <button
                className={`sidebar-link ${
                  activePage === "emissions" ? "active" : ""
                }`}
                onClick={() => {
                  setPassageAouvrir(null)
                  setActivePage("emissions")
                }}
              >
                <Video size={18} />
                <span>Émissions</span>
              </button>
            )}

            {/* RECHERCHE */}

            {peutVoirRecherche && (
              <button
                className={`sidebar-link ${
                  activePage === "recherche" ? "active" : ""
                }`}
                onClick={() => setActivePage("recherche")}
              >
                <Search size={18} />
                <span>Recherche</span>
              </button>
            )}

            {/* GESTION UTILISATEURS : ADMIN UNIQUEMENT */}

            {peutGererUtilisateurs && (
              <button
                className={`sidebar-link ${
                  activePage === "utilisateurs" ? "active" : ""
                }`}
                onClick={() => setActivePage("utilisateurs")}
              >
                <Users size={18} />
                <span>Gestion utilisateurs</span>
              </button>
            )}
          </nav>

          {/* BAS SIDEBAR */}

          <div className="sidebar-bottom">
            <div className="sidebar-security">
              <ShieldCheck size={17} />
              <span>Accès sécurisé ORTM</span>
            </div>
          </div>
        </aside>

        {/* CONTENU PRINCIPAL */}

        <main className="main-content">
          {/* HEADER */}

          <header className="main-header">
            <div className="header-page-info">
              <span className="header-breadcrumb">
                ARCHIVE ÉMISSION
              </span>

              <h2>
                {activePage === "dashboard"
                  ? "Dashboard"
                  : activePage === "emissions"
                    ? "Émissions"
                    : activePage === "recherche"
                      ? "Recherche"
                      : peutGererUtilisateurs
                        ? "Gestion utilisateurs"
                        : "Dashboard"}
              </h2>
            </div>

            {/* UTILISATEUR CONNECTE */}

            <div className="header-user">
              <div className="header-user-avatar">
                <UserRound size={18} />
              </div>

              <div className="header-user-info">
                <strong>{username}</strong>

                <span>
                  {roleUtilisateur === "administrateur"
                    ? "Administrateur"
                    : roleUtilisateur === "archiviste"
                      ? "Archiviste"
                      : "Utilisateur"}
                </span>
              </div>

              <button
                className="header-logout"
                onClick={handleLogout}
                title="Déconnexion"
              >
                <LogOut size={17} />
              </button>
            </div>
          </header>

          {/* DASHBOARD */}

          {activePage === "dashboard" && (
            <div className="dashboard-content">
              {/* PRESENTATION */}

              <section className="dashboard-welcome">
                <div className="dashboard-welcome-icon">
                  <Archive size={28} />
                </div>

                <div className="dashboard-welcome-text">
                  <span className="dashboard-welcome-label">
                    PATRIMOINE AUDIOVISUEL
                  </span>

                  <h2>
                    La mémoire audiovisuelle de Madagascar.
                  </h2>

                  <p>
                    Conservez, transcrivez et retrouvez les
                    émissions de l'ORTM grâce à l'intelligence
                    artificielle.
                  </p>
                </div>

                <div className="dashboard-welcome-decoration">
                  <BrainCircuit size={42} />
                </div>
              </section>

              {/* STATISTIQUES */}

              <section className="dashboard-stats">
                <div className="dashboard-stat-card">
                  <div className="dashboard-stat-icon emissions">
                    <Video size={21} />
                  </div>

                  <div className="dashboard-stat-info">
                    <span>Émissions archivées</span>
                    <strong>{nombreEmissions}</strong>

                    <small>
                      <Archive size={13} />
                      Patrimoine audiovisuel
                    </small>
                  </div>
                </div>

                <div className="dashboard-stat-card">
                  <div className="dashboard-stat-icon transcriptions">
                    <AudioLines size={21} />
                  </div>

                  <div className="dashboard-stat-info">
                    <span>Transcriptions réalisées</span>
                    <strong>{nombreTranscriptions}</strong>

                    <small>
                      <BrainCircuit size={13} />
                      Traitement intelligent
                    </small>
                  </div>
                </div>
              </section>

              {/* PATRIMOINE */}

              <section className="dashboard-section">
                <div className="dashboard-section-heading">
                  <div className="dashboard-section-icon">
                    <BrainCircuit size={19} />
                  </div>

                  <div>
                    <h3>Patrimoine audiovisuel</h3>

                    <p>
                      Une mémoire numérique organisée et
                      accessible.
                    </p>
                  </div>
                </div>
              </section>

              {/* FOOTER */}

              <footer className="dashboard-footer">
                <div className="dashboard-footer-logo">
                  <Archive size={16} />
                </div>

                <span>
                  ARCHIVE ÉMISSION <i>·</i> ORTM ANOSY
                </span>

                <span className="dashboard-footer-ai">
                  <BrainCircuit size={14} />
                  Intelligence artificielle
                </span>
              </footer>
            </div>
          )}

          {/* EMISSIONS */}

          {activePage === "emissions" && (
            <EmissionsPage
                isSuperuser={isSuperuser}
                roleUtilisateur={roleUtilisateur}
                resultatAouvrir={passageAouvrir}
                onResultatTraite={() => setPassageAouvrir(null)}
            />
          )}

          {/* RECHERCHE */}

          {activePage === "recherche" && (
            <RecherchePage
              onResultatClick={(resultat) => {
                setPassageAouvrir(resultat)
                setActivePage("emissions")
              }}
            />
          )}

          {/* GESTION UTILISATEURS : ADMIN UNIQUEMENT */}

          {activePage === "utilisateurs" &&
            peutGererUtilisateurs && (
              <GestionUtilisateursPage />
            )}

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
      {/* PANNEAU PRESENTATION */}

      <div className="login-brand-panel">
        <div className="login-brand">
          <div className="login-brand-logo">
            <Archive size={27} />
          </div>

          <div>
            <h1>ARCHIVE ÉMISSION</h1>
            <span>ORTM · ANOSY</span>
          </div>
        </div>

        <div className="login-brand-content">
          <span className="login-eyebrow">
            PATRIMOINE AUDIOVISUEL
          </span>

          <h2>
            La mémoire audiovisuelle
            <br />
            de Madagascar.
          </h2>

          <p>
            Une nouvelle manière de préserver, comprendre et
            retrouver les émissions qui racontent notre histoire.
          </p>

          <div className="login-features">
            {/* ARCHIVER */}

            <div className="login-feature">
              <div className="login-feature-icon">
                <Archive size={19} />
              </div>

              <div>
                <strong>Archiver</strong>
                <span>Conserver le patrimoine vidéo</span>
              </div>
            </div>

            {/* TRANSCRIRE */}

            <div className="login-feature">
              <div className="login-feature-icon">
                <AudioLines size={19} />
              </div>

              <div>
                <strong>Transcrire</strong>
                <span>Transformer la parole en texte</span>
              </div>
            </div>

            {/* ANALYSER */}

            <div className="login-feature">
              <div className="login-feature-icon">
                <BrainCircuit size={19} />
              </div>

              <div>
                <strong>Analyser</strong>
                <span>Comprendre grâce à l'IA</span>
              </div>
            </div>

            {/* RETROUVER */}

            <div className="login-feature">
              <div className="login-feature-icon">
                <Search size={19} />
              </div>

              <div>
                <strong>Retrouver</strong>
                <span>Rechercher chaque passage</span>
              </div>
            </div>
          </div>
        </div>

        {/* FOOTER PRESENTATION */}

        <div className="login-brand-footer">
          <ShieldCheck size={15} />
          <span>ARCHIVES AUDIOVISUELLES · ORTM</span>
        </div>
      </div>

      {/* PANNEAU CONNEXION */}

      <div className="login-form-panel">
        <div className="login-form-container">
          {/* TITRE */}

          <div className="login-form-heading">
            <div className="login-form-small-logo">
              <Archive size={20} />
            </div>

            <span className="login-form-label">
              ESPACE DE CONNEXION
            </span>

            <h2>Bienvenue</h2>

            <p>
              Connectez-vous pour accéder aux archives
              audiovisuelles.
            </p>
          </div>

          {/* FORMULAIRE */}

          <form onSubmit={handleLogin} className="login-form">
            {/* NOM UTILISATEUR */}

            <div className="login-input-group">
              <label htmlFor="login-username">
                Nom d'utilisateur
              </label>

              <div className="login-input-wrapper">
                <UserRound size={17} />

                <input
                  id="login-username"
                  type="text"
                  placeholder="Votre nom d'utilisateur"
                  value={loginUsername}
                  onChange={(e) =>
                    setLoginUsername(e.target.value)
                  }
                  required
                  autoComplete="username"
                />
              </div>
            </div>

            {/* MOT DE PASSE */}

            <div className="login-input-group">
              <label htmlFor="login-password">
                Mot de passe
              </label>

              <div className="login-input-wrapper">
                <LockKeyhole size={17} />

                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Votre mot de passe"
                  value={loginPassword}
                  onChange={(e) =>
                    setLoginPassword(e.target.value)
                  }
                  required
                  autoComplete="current-password"
                />

                {/* AFFICHER / MASQUER */}

                <button
                  type="button"
                  className="login-password-toggle"
                  onClick={() =>
                    setShowPassword(!showPassword)
                  }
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
                </button>
              </div>
            </div>

            {/* ERREUR */}

            {loginError && (
              <div className="login-error">
                {loginError}
              </div>
            )}

            {/* MESSAGE SUCCESS */}

            {success && (
              <div className="login-success">
                {success}
              </div>
            )}

            {/* BOUTON CONNEXION */}

            <button
              type="submit"
              className="login-submit"
              disabled={loginLoading}
            >
              <span>
                {loginLoading
                  ? "Connexion en cours..."
                  : "Se connecter"}
              </span>

              {!loginLoading && <ArrowRight size={18} />}
            </button>
          </form>

          {/* SECURITE */}

          <div className="login-security">
            <ShieldCheck size={16} />
            <span>Connexion sécurisée</span>
          </div>

          {/* FOOTER */}

          <div className="login-form-footer">
            <span>ORTM · ANOSY</span>
            <span>ARCHIVE ÉMISSION</span>
          </div>
        </div>
      </div>
    </div>
  )
}

export default App
