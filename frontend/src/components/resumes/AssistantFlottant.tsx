
import { useEffect, useMemo, useRef, useState } from "react"
import {
  Archive,
  BrainCircuit,
  MessageCircle,
  Send,
  Sparkles,
  Video,
  LoaderCircle,
  AlertCircle,
  RefreshCw,
  Bot,
  UserRound,
  X,
  Minus,
} from "lucide-react"
import "./AssistantFlottant.css"

interface Emission {
  id: string
  titre: string
  description: string | null
  source: string
  date_diffusion: string | null
  duree_secondes: number | null
  nom_fichier: string
  url_miniature: string | null
  url_video: string | null
  statut: string
  validation_admin?: string
  tache_transcription?: {
    statut: string
  } | null
}

interface Message {
  id: string
  role: "user" | "assistant"
  content: string
}

interface ApiMessage {
  role: "user" | "assistant"
  content: string
}

const EMISSIONS_API = "http://localhost:8000/api/emissions/"
const CHAT_API = "http://localhost:8000/api/emissions"
const CSRF_API = "http://localhost:8000/api/csrf/"
const MEDIA_BASE_URL = "http://localhost:8000"

// ============================================================
// RÉCUPÉRATION DU COOKIE CSRF
// ============================================================

function obtenirCookie(nom: string): string | null {
  const cookies = document.cookie.split(";")

  for (const cookie of cookies) {
    const [cle, ...valeurs] = cookie.trim().split("=")

    if (cle === nom) {
      return decodeURIComponent(valeurs.join("="))
    }
  }

  return null
}

// ============================================================
// UTILITAIRES
// ============================================================

function mediaUrl(url: string | null | undefined) {
  if (!url) return ""
  if (/^https?:\/\//i.test(url)) return url

  return `${MEDIA_BASE_URL}${url.startsWith("/") ? "" : "/"}${url}`
}

function formaterDuree(secondes: number | null) {
  if (secondes == null) return "Durée inconnue"

  const total = Math.max(0, Math.floor(secondes))
  const minutes = Math.floor(total / 60)
  const reste = total % 60

  if (minutes > 0) {
    return `${minutes} min ${reste.toString().padStart(2, "0")} s`
  }

  return `${reste} s`
}

function extraireErreur(data: any) {
  if (typeof data === "string") return data
  if (data?.detail) return data.detail
  if (data?.error) return data.error

  return "Une erreur est survenue."
}

// ============================================================
// AFFICHAGE MARKDOWN
// ============================================================

function afficherMarkdown(texte: string) {
  const lignes = texte.split("\n")

  return lignes.map((ligne, index) => {
    const propre = ligne.trim()

    if (!propre) {
      return <div className="assistant-markdown-space" key={index} />
    }

    if (propre.startsWith("### ")) {
      return <h4 key={index}>{propre.slice(4)}</h4>
    }

    if (propre.startsWith("## ")) {
      return <h3 key={index}>{propre.slice(3)}</h3>
    }

    if (propre.startsWith("# ")) {
      return <h2 key={index}>{propre.slice(2)}</h2>
    }

    if (/^[-*]\s+/.test(propre)) {
      return (
        <div className="assistant-markdown-list" key={index}>
          <span>•</span>
          <span>{propre.replace(/^[-*]\s+/, "")}</span>
        </div>
      )
    }

    if (/^\d+[.)]\s+/.test(propre)) {
      const numero = propre.match(/^\d+[.)]/)?.[0]

      return (
        <div className="assistant-markdown-list" key={index}>
          <span>{numero}</span>
          <span>{propre.replace(/^\d+[.)]\s+/, "")}</span>
        </div>
      )
    }

    return <p key={index}>{propre}</p>
  })
}

// ============================================================
// COMPOSANT PRINCIPAL
// ============================================================

export default function AssistantFlottant() {
  const [ouvert, setOuvert] = useState(false)
  const [emissions, setEmissions] = useState<Emission[]>([])
  const [emissionId, setEmissionId] = useState("")
  const [messages, setMessages] = useState<Message[]>([])
  const [messageSaisie, setMessageSaisie] = useState("")
  const [chargementEmissions, setChargementEmissions] = useState(true)
  const [envoiEnCours, setEnvoiEnCours] = useState(false)
  const [erreur, setErreur] = useState("")
  const [erreurEmissions, setErreurEmissions] = useState("")

  const zoneMessagesRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const emissionSelectionnee = useMemo(
    () => emissions.find((emission) => emission.id === emissionId) ?? null,
    [emissions, emissionId]
  )

  // ============================================================
  // CHARGEMENT DU COOKIE CSRF ET DES ÉMISSIONS
  // ============================================================

  useEffect(() => {
    const controleur = new AbortController()

    async function chargerEmissions() {
      setChargementEmissions(true)
      setErreurEmissions("")

      try {
        // Initialiser le cookie CSRF auprès de Django
        const csrfResponse = await fetch(CSRF_API, {
          method: "GET",
          credentials: "include",
          signal: controleur.signal,
        })

        if (!csrfResponse.ok) {
          throw new Error(
            "Impossible d'initialiser la protection CSRF."
          )
        }

        // Vérifier que le cookie est bien disponible
        const csrfToken = obtenirCookie("csrftoken")

        if (!csrfToken) {
          throw new Error(
            "Le cookie CSRF est introuvable. Vérifiez les paramètres Django."
          )
        }

        // Charger les émissions après initialisation CSRF
        const response = await fetch(EMISSIONS_API, {
          method: "GET",
          credentials: "include",
          signal: controleur.signal,
        })

        const data = await response.json().catch(() => [])

        if (!response.ok) {
          throw new Error(extraireErreur(data))
        }

        const liste: Emission[] = Array.isArray(data)
          ? data
          : data.results ?? []

        const disponibles = liste.filter((emission) => {
          const transcriptionTerminee =
            emission.tache_transcription?.statut === "terminee" ||
            emission.statut === "terminee"

          const validee =
            !emission.validation_admin ||
            emission.validation_admin === "validee"

          return transcriptionTerminee && validee
        })

        setEmissions(disponibles)

        if (disponibles.length > 0) {
          setEmissionId((actuel) =>
            disponibles.some((emission) => emission.id === actuel)
              ? actuel
              : disponibles[0].id
          )
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return

        setErreurEmissions(
          err instanceof Error
            ? err.message
            : "Impossible de charger les émissions."
        )
      } finally {
        if (!controleur.signal.aborted) {
          setChargementEmissions(false)
        }
      }
    }

    chargerEmissions()

    return () => controleur.abort()
  }, [])

  // ============================================================
  // DÉFILEMENT AUTOMATIQUE DES MESSAGES
  // ============================================================

  useEffect(() => {
    if (!ouvert) return

    zoneMessagesRef.current?.scrollTo({
      top: zoneMessagesRef.current.scrollHeight,
      behavior: "smooth",
    })
  }, [messages, envoiEnCours, ouvert])

  // ============================================================
  // CHANGEMENT D'ÉMISSION
  // ============================================================

  function changerEmission(id: string) {
    if (envoiEnCours) return

    setEmissionId(id)
    setMessages([])
    setErreur("")
    setMessageSaisie("")
  }

  // ============================================================
  // ENVOI D'UN MESSAGE À L'ASSISTANT IA
  // ============================================================

  async function envoyerMessage(texte?: string) {
    const contenu = (texte ?? messageSaisie).trim()

    if (!contenu || !emissionId || envoiEnCours) return

    const messageUtilisateur: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: contenu,
    }

    const conversation = [...messages, messageUtilisateur]

    setMessages(conversation)
    setMessageSaisie("")
    setErreur("")
    setEnvoiEnCours(true)

    try {
      const historiqueApi: ApiMessage[] = conversation.map((message) => ({
        role: message.role,
        content: message.content,
      }))

      // Récupérer le jeton CSRF
      const csrfToken = obtenirCookie("csrftoken")

      if (!csrfToken) {
        throw new Error(
          "Jeton CSRF introuvable. Rechargez la page pour réinitialiser la protection."
        )
      }

      // Envoyer la question à Django avec le jeton CSRF
      const response = await fetch(`${CHAT_API}/${emissionId}/chat/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRFToken": csrfToken,
        },
        body: JSON.stringify({
          messages: historiqueApi,
        }),
      })

      const data = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(extraireErreur(data))
      }

      if (!data.reply) {
        throw new Error("L'assistant n'a retourné aucune réponse.")
      }

      const messageAssistant: Message = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: data.reply,
      }

      setMessages((actuels) => [...actuels, messageAssistant])
    } catch (err) {
      setErreur(
        err instanceof Error
          ? err.message
          : "Impossible de contacter l'assistant IA."
      )
    } finally {
      setEnvoiEnCours(false)

      if (ouvert) {
        inputRef.current?.focus()
      }
    }
  }

  // ============================================================
  // NOUVELLE CONVERSATION
  // ============================================================

  function nouvelleConversation() {
    if (envoiEnCours) return

    setMessages([])
    setErreur("")
    setMessageSaisie("")
    inputRef.current?.focus()
  }

  // ============================================================
  // GESTION DU CLAVIER
  // ============================================================

  function gererClavier(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      envoyerMessage()
    }
  }

  const suggestions = [
    "Résume cette émission.",
    "Quels sont les points essentiels ?",
    "Explique les notions abordées.",
  ]

  // ============================================================
  // INTERFACE DU WIDGET
  // ============================================================

  return (
    <div className="assistant-flottant">
      {!ouvert ? (
        <button
          type="button"
          className="assistant-bulle"
          onClick={() => setOuvert(true)}
          aria-label="Ouvrir l'assistant IA"
          title="Assistant IA"
        >
          <BrainCircuit size={25} />
          <span className="assistant-bulle-indicateur" />
        </button>
      ) : (
        <section className="assistant-fenetre">
          <header className="assistant-entete">
            <div className="assistant-identite">
              <div className="assistant-logo">
                <BrainCircuit size={21} />
              </div>

              <div>
                <strong>Assistant IA</strong>
                <span>
                  <i />
                  ARCHIVE ÉMISSION · ORTM
                </span>
              </div>
            </div>

            <div className="assistant-actions">
              <button
                type="button"
                onClick={() => setOuvert(false)}
                title="Réduire"
                aria-label="Réduire l'assistant"
              >
                <Minus size={17} />
              </button>

              <button
                type="button"
                onClick={() => setOuvert(false)}
                title="Fermer"
                aria-label="Fermer l'assistant"
              >
                <X size={17} />
              </button>
            </div>
          </header>

          <div className="assistant-emission-zone">
            <div className="assistant-emission-label">
              <Video size={14} />
              <span>ÉMISSION À EXPLORER</span>
            </div>

            {chargementEmissions ? (
              <div className="assistant-etat">
                <LoaderCircle size={16} className="assistant-spinner" />
                Chargement des émissions...
              </div>
            ) : erreurEmissions ? (
              <div className="assistant-erreur-compacte">
                <AlertCircle size={15} />
                {erreurEmissions}
              </div>
            ) : emissions.length === 0 ? (
              <div className="assistant-etat">
                <Archive size={16} />
                Aucune transcription disponible.
              </div>
            ) : (
              <div className="assistant-select-ligne">
                {emissionSelectionnee?.url_miniature && (
                  <img
                    src={mediaUrl(emissionSelectionnee.url_miniature)}
                    alt=""
                  />
                )}

                <div className="assistant-select-contenu">
                  <select
                    value={emissionId}
                    onChange={(event) => changerEmission(event.target.value)}
                    disabled={envoiEnCours}
                    aria-label="Choisir une émission"
                  >
                    {emissions.map((emission) => (
                      <option key={emission.id} value={emission.id}>
                        {emission.titre}
                      </option>
                    ))}
                  </select>

                  {emissionSelectionnee && (
                    <small>
                      {emissionSelectionnee.source || "Source non précisée"}
                      {" · "}
                      {formaterDuree(emissionSelectionnee.duree_secondes)}
                    </small>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="assistant-conversation-barre">
            <span>
              <MessageCircle size={14} />
              Conversation
            </span>

            <button
              type="button"
              onClick={nouvelleConversation}
              disabled={envoiEnCours || messages.length === 0}
              title="Nouvelle conversation"
            >
              <RefreshCw size={13} />
              Nouveau
            </button>
          </div>

          <div className="assistant-messages" ref={zoneMessagesRef}>
            {messages.length === 0 ? (
              <div className="assistant-bienvenue">
                <div className="assistant-bienvenue-icone">
                  <Sparkles size={22} />
                </div>

                <strong>Bonjour !</strong>

                <p>
                  Je peux vous aider à explorer le contenu des émissions
                  archivées de l'ORTM.
                </p>

                <span className="assistant-suggestion-titre">
                  Essayez par exemple :
                </span>

                <div className="assistant-suggestions">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => envoyerMessage(suggestion)}
                      disabled={!emissionId || envoiEnCours}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={`assistant-message ${message.role}`}
                >
                  <div className="assistant-avatar">
                    {message.role === "assistant" ? (
                      <Bot size={16} />
                    ) : (
                      <UserRound size={16} />
                    )}
                  </div>

                  <div className="assistant-message-contenu">
                    <span className="assistant-message-auteur">
                      {message.role === "assistant" ? "Assistant IA" : "Vous"}
                    </span>

                    <div className="assistant-bulle-message">
                      {message.role === "assistant"
                        ? afficherMarkdown(message.content)
                        : message.content}
                    </div>
                  </div>
                </div>
              ))
            )}

            {envoiEnCours && (
              <div className="assistant-message assistant">
                <div className="assistant-avatar">
                  <Bot size={16} />
                </div>

                <div className="assistant-typing">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}
          </div>

          {erreur && (
            <div className="assistant-erreur">
              <AlertCircle size={15} />
              <span>{erreur}</span>
            </div>
          )}

          <form
            className="assistant-saisie"
            onSubmit={(event) => {
              event.preventDefault()
              envoyerMessage()
            }}
          >
            <textarea
              ref={inputRef}
              value={messageSaisie}
              onChange={(event) => setMessageSaisie(event.target.value)}
              onKeyDown={gererClavier}
              placeholder={
                emissionId
                  ? "Posez votre question..."
                  : "Sélectionnez une émission..."
              }
              rows={1}
              disabled={!emissionId || envoiEnCours}
            />

            <button
              type="submit"
              disabled={!messageSaisie.trim() || !emissionId || envoiEnCours}
              aria-label="Envoyer le message"
              title="Envoyer"
            >
              {envoiEnCours ? (
                <LoaderCircle size={19} className="assistant-spinner" />
              ) : (
                <Send size={18} />
              )}
            </button>
          </form>

          <footer className="assistant-pied">
            <Sparkles size={12} />
            Les réponses sont basées sur la transcription de l'émission.
          </footer>
        </section>
      )}
    </div>
  )
}
