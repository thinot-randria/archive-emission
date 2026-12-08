import { useCallback, useEffect, useRef, useState } from "react"
import { Bell, CheckCheck, LoaderCircle } from "lucide-react"

const API_URL = "http://localhost:8000/api/notifications/"
const CSRF_API_URL = "http://localhost:8000/api/auth/csrf/"

interface NotificationItem {
  id: string
  titre: string
  message: string
  lue: boolean
  date_creation: string
  emission_id: string | null
  emission_titre: string | null
}

interface NotificationsAdminProps {
  onOuvrirEmission: (emissionId: string) => void
}

function obtenirCookie(nom: string) {
  return document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(`${nom}=`))
    ?.split("=")[1]
}

function formaterMoment(valeur: string) {
  const date = new Date(valeur)
  if (Number.isNaN(date.getTime())) return ""

  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export default function NotificationsAdmin({
  onOuvrirEmission,
}: NotificationsAdminProps) {
  const [ouvert, setOuvert] = useState(false)
  const [chargement, setChargement] = useState(false)
  const [erreur, setErreur] = useState("")
  const [nonLues, setNonLues] = useState(0)
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const zoneRef = useRef<HTMLDivElement>(null)

  const charger = useCallback(async () => {
    try {
      const response = await fetch(API_URL, { credentials: "include" })

      if (response.status === 401 || response.status === 403) {
        setErreur("Les notifications sont réservées à l'administrateur.")
        setNotifications([])
        setNonLues(0)
        return
      }

      if (!response.ok) {
        setErreur("Impossible de charger les notifications.")
        return
      }

      const data = await response.json()
      setErreur("")
      setNonLues(Number(data.non_lues) || 0)
      setNotifications(Array.isArray(data.resultats) ? data.resultats : [])
    } catch {
      setErreur("Impossible de contacter le serveur.")
    }
  }, [])

  useEffect(() => {
    charger()
    const intervalle = window.setInterval(charger, 20000)
    return () => window.clearInterval(intervalle)
  }, [charger])

  useEffect(() => {
    function fermerSiDehors(event: MouseEvent) {
      if (!zoneRef.current?.contains(event.target as Node)) {
        setOuvert(false)
      }
    }

    function surEchap(event: KeyboardEvent) {
      if (event.key === "Escape") setOuvert(false)
    }

    document.addEventListener("mousedown", fermerSiDehors)
    document.addEventListener("keydown", surEchap)
    return () => {
      document.removeEventListener("mousedown", fermerSiDehors)
      document.removeEventListener("keydown", surEchap)
    }
  }, [])

  async function csrf() {
    await fetch(CSRF_API_URL, { credentials: "include" })
    return obtenirCookie("csrftoken")
  }

  async function marquerLue(id: string) {
    const token = await csrf()
    await fetch(`${API_URL}${id}/lire/`, {
      method: "POST",
      credentials: "include",
      headers: token
        ? { "X-CSRFToken": decodeURIComponent(token) }
        : {},
    })
  }

  async function toutLire() {
    setChargement(true)
    try {
      const token = await csrf()
      await fetch(`${API_URL}tout-lire/`, {
        method: "POST",
        credentials: "include",
        headers: token
          ? { "X-CSRFToken": decodeURIComponent(token) }
          : {},
      })
      await charger()
    } finally {
      setChargement(false)
    }
  }

  async function ouvrirNotification(notification: NotificationItem) {
    if (!notification.lue) {
      try {
        await marquerLue(notification.id)
      } catch {
        // l'ouverture de l'émission reste prioritaire
      }
    }

    setOuvert(false)
    await charger()

    if (notification.emission_id) {
      onOuvrirEmission(notification.emission_id)
    }
  }

  const badge =
    nonLues > 9 ? "9+" : nonLues > 0 ? String(nonLues) : ""

  return (
    <div className="notif-zone" ref={zoneRef}>
      <button
        type="button"
        className={`notif-bouton ${nonLues > 0 ? "a-nouvelles" : ""}`}
        onClick={() => {
          setOuvert((valeur) => !valeur)
          charger()
        }}
        aria-label="Notifications"
        aria-expanded={ouvert}
        title="Notifications"
      >
        <Bell size={20} strokeWidth={2.2} />
        {badge && <span className="notif-badge">{badge}</span>}
      </button>

      {ouvert && (
        <div className="notif-panneau" role="dialog" aria-label="Notifications">
          <div className="notif-entete">
            <strong>Notifications</strong>
            <button
              type="button"
              onClick={toutLire}
              disabled={chargement || nonLues === 0}
            >
              {chargement ? (
                <LoaderCircle size={15} className="spin" />
              ) : (
                <CheckCheck size={15} />
              )}
              Tout lire
            </button>
          </div>

          {erreur ? (
            <p className="notif-vide" role="alert">{erreur}</p>
          ) : notifications.length === 0 ? (
            <p className="notif-vide">
              Aucune vidéo en attente de validation.
            </p>
          ) : (
            <ul className="notif-liste">
              {notifications.map((notification) => (
                <li key={notification.id}>
                  <button
                    type="button"
                    className={notification.lue ? "lue" : "non-lue"}
                    onClick={() => ouvrirNotification(notification)}
                  >
                    <span className="notif-point" />
                    <span>
                      <strong>{notification.titre}</strong>
                      <em>{notification.message}</em>
                      <small>{formaterMoment(notification.date_creation)}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
