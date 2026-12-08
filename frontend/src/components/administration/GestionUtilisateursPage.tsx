
import { useEffect, useState, type FormEvent } from "react"
import {
  Users,
  UserPlus,
  Search,
  ShieldCheck,
  UserRound,
  Pencil,
  Trash2,
  Power,
  LoaderCircle,
  X,
  Mail,
  LockKeyhole,
  RefreshCw,
} from "lucide-react"

const API_URL = "http://localhost:8000/api/auth"

type RoleUtilisateur = "administrateur" | "archiviste" | "utilisateur"

interface Utilisateur {
  id: number
  username: string
  email: string
  role: RoleUtilisateur
  is_active: boolean
  date_joined: string
  last_login: string | null
}

interface FormulaireUtilisateur {
  username: string
  email: string
  password: string
  role: "archiviste" | "utilisateur"
}

const formulaireInitial: FormulaireUtilisateur = {
  username: "",
  email: "",
  password: "",
  role: "utilisateur",
}

function obtenirCSRFToken() {
  return document.cookie
    .split("; ")
    .find((ligne) => ligne.startsWith("csrftoken="))
    ?.split("=")[1]
}

function formaterDate(date: string | null) {
  if (!date) return "Jamais connecté"

  return new Date(date).toLocaleString("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  })
}

function obtenirInitiales(username: string) {
  return username.slice(0, 2).toUpperCase()
}

export default function GestionUtilisateursPage() {
  const [utilisateurs, setUtilisateurs] = useState<Utilisateur[]>([])
  const [chargement, setChargement] = useState(true)
  const [recherche, setRecherche] = useState("")
  const [erreur, setErreur] = useState("")
  const [message, setMessage] = useState("")
  const [modalOuverte, setModalOuverte] = useState(false)
  const [utilisateurModifie, setUtilisateurModifie] =
    useState<Utilisateur | null>(null)
  const [formulaire, setFormulaire] =
    useState<FormulaireUtilisateur>(formulaireInitial)
  const [enregistrement, setEnregistrement] = useState(false)

  // ----------------------------------------------------------
  // CHARGEMENT DES UTILISATEURS
  // ----------------------------------------------------------

  useEffect(() => {
    chargerUtilisateurs()
  }, [])

  async function chargerUtilisateurs() {
    setChargement(true)
    setErreur("")

    try {
      const response = await fetch(`${API_URL}/users/`, {
        credentials: "include",
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || "Impossible de charger les utilisateurs."
        )
      }

      setUtilisateurs(data.utilisateurs ?? [])
    } catch (error) {
      setErreur(
        error instanceof Error
          ? error.message
          : "Erreur de chargement."
      )
    } finally {
      setChargement(false)
    }
  }

  // ----------------------------------------------------------
  // OUVERTURE DU FORMULAIRE
  // ----------------------------------------------------------

  function ouvrirCreation() {
    setUtilisateurModifie(null)
    setFormulaire(formulaireInitial)
    setErreur("")
    setMessage("")
    setModalOuverte(true)
  }

  function ouvrirModification(user: Utilisateur) {
    setUtilisateurModifie(user)

    setFormulaire({
      username: user.username,
      email: user.email ?? "",
      password: "",
      role:
        user.role === "archiviste"
          ? "archiviste"
          : "utilisateur",
    })

    setErreur("")
    setMessage("")
    setModalOuverte(true)
  }

  function fermerModal() {
    if (enregistrement) return

    setModalOuverte(false)
    setUtilisateurModifie(null)
    setFormulaire(formulaireInitial)
  }

  // ----------------------------------------------------------
  // CREATION / MODIFICATION
  // ----------------------------------------------------------

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()

    setErreur("")
    setMessage("")
    setEnregistrement(true)

    try {
      const csrfToken = obtenirCSRFToken()

      const modification = Boolean(utilisateurModifie)

      const url = modification
        ? `${API_URL}/users/${utilisateurModifie!.id}/`
        : `${API_URL}/users/`

      const payload: Record<string, unknown> = {
        username: formulaire.username.trim(),
        email: formulaire.email.trim(),
        role: formulaire.role,
      }

      if (formulaire.password.trim()) {
        payload.password = formulaire.password
      }

      if (!modification) {
        payload.password = formulaire.password
      }

      const response = await fetch(url, {
        method: modification ? "PATCH" : "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken
            ? { "X-CSRFToken": csrfToken }
            : {}),
        },
        body: JSON.stringify(payload),
      })

      const data = await response.json()

      if (!response.ok) {
        const detail = Array.isArray(data.detail)
          ? data.detail.join(" ")
          : data.detail || "Impossible d'enregistrer le compte."

        throw new Error(detail)
      }

      setModalOuverte(false)
      setUtilisateurModifie(null)
      setFormulaire(formulaireInitial)

      setMessage(
        modification
          ? "Compte modifié avec succès."
          : "Compte créé avec succès."
      )

      await chargerUtilisateurs()
    } catch (error) {
      setErreur(
        error instanceof Error
          ? error.message
          : "Une erreur est survenue."
      )
    } finally {
      setEnregistrement(false)
    }
  }

  // ----------------------------------------------------------
  // ACTIVATION / DESACTIVATION
  // ----------------------------------------------------------

  async function changerStatut(user: Utilisateur) {
    const csrfToken = obtenirCSRFToken()

    setErreur("")
    setMessage("")

    try {
      const response = await fetch(
        `${API_URL}/users/${user.id}/`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(csrfToken
              ? { "X-CSRFToken": csrfToken }
              : {}),
          },
          body: JSON.stringify({
            is_active: !user.is_active,
          }),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || "Impossible de modifier le statut."
        )
      }

      setMessage(
        user.is_active
          ? "Compte désactivé."
          : "Compte activé."
      )

      await chargerUtilisateurs()
    } catch (error) {
      setErreur(
        error instanceof Error
          ? error.message
          : "Erreur de modification du statut."
      )
    }
  }

  // ----------------------------------------------------------
  // SUPPRESSION
  // ----------------------------------------------------------

  async function supprimerUtilisateur(user: Utilisateur) {
    const confirmer = window.confirm(
      `Voulez-vous vraiment supprimer le compte "${user.username}" ? Cette action est irréversible.`
    )

    if (!confirmer) return

    const csrfToken = obtenirCSRFToken()

    setErreur("")
    setMessage("")

    try {
      const response = await fetch(
        `${API_URL}/users/${user.id}/`,
        {
          method: "DELETE",
          credentials: "include",
          headers: {
            ...(csrfToken
              ? { "X-CSRFToken": csrfToken }
              : {}),
          },
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || "Impossible de supprimer ce compte."
        )
      }

      setMessage(data.message || "Compte supprimé.")

      await chargerUtilisateurs()
    } catch (error) {
      setErreur(
        error instanceof Error
          ? error.message
          : "Erreur de suppression."
      )
    }
  }

  // ----------------------------------------------------------
  // FILTRE
  // ----------------------------------------------------------

  const utilisateursFiltres = utilisateurs.filter((user) => {
    const texte = recherche.toLowerCase().trim()

    if (!texte) return true

    return (
      user.username.toLowerCase().includes(texte) ||
      user.email.toLowerCase().includes(texte) ||
      user.role.toLowerCase().includes(texte)
    )
  })

  const nombreArchivistes = utilisateurs.filter(
    (u) => u.role === "archiviste"
  ).length

  const nombreUtilisateurs = utilisateurs.filter(
    (u) => u.role === "utilisateur"
  ).length

  const nombreActifs = utilisateurs.filter(
    (u) => u.is_active
  ).length

  // ----------------------------------------------------------
  // AFFICHAGE
  // ----------------------------------------------------------

  return (
    <div className="w-full min-w-0 space-y-6 p-4 sm:p-6 lg:p-8">

      {/* EN-TETE */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-[0.15em] text-slate-500">
            <ShieldCheck size={15} />
            ADMINISTRATION
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Gestion des utilisateurs
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Gérez les comptes, les rôles et les accès à l'archive.
          </p>
        </div>

        <button
          onClick={ouvrirCreation}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white transition hover:bg-slate-700"
        >
          <UserPlus size={17} />
          Ajouter un utilisateur
        </button>
      </div>

      {/* STATISTIQUES */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">
              Total des comptes
            </span>
            <Users size={19} className="text-slate-400" />
          </div>

          <strong className="mt-3 block text-3xl font-semibold text-slate-900">
            {utilisateurs.length}
          </strong>

          <p className="mt-1 text-xs text-slate-400">
            Comptes enregistrés
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">
              Archivistes
            </span>
            <ShieldCheck size={19} className="text-emerald-700" />
          </div>

          <strong className="mt-3 block text-3xl font-semibold text-slate-900">
            {nombreArchivistes}
          </strong>

          <p className="mt-1 text-xs text-slate-400">
            Gestion du patrimoine
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">
              Utilisateurs
            </span>
            <UserRound size={19} className="text-violet-500" />
          </div>

          <strong className="mt-3 block text-3xl font-semibold text-slate-900">
            {nombreUtilisateurs}
          </strong>

          <p className="mt-1 text-xs text-slate-400">
            Consultation des archives
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">
              Comptes actifs
            </span>
            <Power size={19} className="text-emerald-500" />
          </div>

          <strong className="mt-3 block text-3xl font-semibold text-slate-900">
            {nombreActifs}
          </strong>

          <p className="mt-1 text-xs text-slate-400">
            Accès autorisés
          </p>
        </div>
      </div>

      {/* MESSAGES */}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {message}
        </div>
      )}

      {erreur && !modalOuverte && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {erreur}
        </div>
      )}

      {/* TABLEAU */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">

        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-slate-900">
              Comptes enregistrés
            </h2>

            <p className="mt-1 text-xs text-slate-500">
              {utilisateursFiltres.length} résultat(s)
            </p>
          </div>

          <div className="flex gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 sm:w-64">
              <Search size={16} className="shrink-0 text-slate-400" />

              <input
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
                placeholder="Rechercher un compte..."
                className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none"
              />
            </div>

            <button
              onClick={chargerUtilisateurs}
              title="Actualiser"
              className="rounded-xl border border-slate-200 p-3 text-slate-500 transition hover:bg-slate-50"
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {chargement ? (
          <div className="flex min-h-60 flex-col items-center justify-center gap-3 text-slate-400">
            <LoaderCircle size={24} className="animate-spin" />
            <span className="text-sm">Chargement des comptes...</span>
          </div>
        ) : utilisateursFiltres.length === 0 ? (
          <div className="flex min-h-60 flex-col items-center justify-center gap-3 text-slate-400">
            <Users size={30} />
            <p className="text-sm">Aucun utilisateur trouvé.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead className="bg-slate-50">
                <tr className="text-xs text-slate-500">
                  <th className="px-5 py-3 font-medium">Utilisateur</th>
                  <th className="px-5 py-3 font-medium">Rôle</th>
                  <th className="px-5 py-3 font-medium">Statut</th>
                  <th className="px-5 py-3 font-medium">Dernière connexion</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {utilisateursFiltres.map((user) => (
                  <tr
                    key={user.id}
                    className="transition hover:bg-slate-50/70"
                  >
                    {/* UTILISATEUR */}
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-sm font-semibold text-slate-600">
                          {obtenirInitiales(user.username)}
                        </div>

                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-slate-900">
                            {user.username}
                          </div>

                          <div className="mt-1 flex items-center gap-1 text-xs text-slate-400">
                            <Mail size={12} />
                            {user.email || "Aucune adresse email"}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* ROLE */}
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                          user.role === "administrateur"
                            ? "bg-violet-100 text-violet-700"
                            : user.role === "archiviste"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {user.role === "administrateur" ? (
                          <ShieldCheck size={13} />
                        ) : user.role === "archiviste" ? (
                          <ArchiveIcon />
                        ) : (
                          <UserRound size={13} />
                        )}

                        {user.role === "administrateur"
                          ? "Administrateur"
                          : user.role === "archiviste"
                            ? "Archiviste"
                            : "Utilisateur"}
                      </span>
                    </td>

                    {/* STATUT */}
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                          user.is_active
                            ? "text-emerald-600"
                            : "text-red-500"
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            user.is_active
                              ? "bg-emerald-500"
                              : "bg-red-500"
                          }`}
                        />

                        {user.is_active ? "Actif" : "Désactivé"}
                      </span>
                    </td>

                    {/* DERNIERE CONNEXION */}
                    <td className="px-5 py-4">
                      <span className="text-xs text-slate-500">
                        {formaterDate(user.last_login)}
                      </span>
                    </td>

                    {/* ACTIONS */}
                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => ouvrirModification(user)}
                          title="Modifier le compte"
                          className="rounded-lg p-2 text-slate-500 transition hover:bg-emerald-50 hover:text-emerald-800"
                        >
                          <Pencil size={16} />
                        </button>

                        <button
                          onClick={() => changerStatut(user)}
                          title={
                            user.is_active
                              ? "Désactiver"
                              : "Activer"
                          }
                          className={`rounded-lg p-2 transition ${
                            user.is_active
                              ? "text-slate-500 hover:bg-amber-50 hover:text-amber-600"
                              : "text-emerald-600 hover:bg-emerald-50"
                          }`}
                        >
                          <Power size={16} />
                        </button>

                        <button
                          onClick={() => supprimerUtilisateur(user)}
                          title="Supprimer le compte"
                          className="rounded-lg p-2 text-slate-500 transition hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL CREATION / MODIFICATION */}
      {modalOuverte && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-sm">
          <div className="my-auto w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">

            {/* MODAL HEADER */}
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  {utilisateurModifie
                    ? "Modifier un compte"
                    : "Créer un compte"}
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Configurez les informations et les autorisations.
                </p>
              </div>

              <button
                onClick={fermerModal}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            {/* FORMULAIRE */}
            <form onSubmit={handleSubmit} className="space-y-4 p-6">

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Nom d'utilisateur
                </label>

                <input
                  value={formulaire.username}
                  onChange={(e) =>
                    setFormulaire({
                      ...formulaire,
                      username: e.target.value,
                    })
                  }
                  required
                  autoComplete="username"
                  placeholder="Nom d'utilisateur"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-100"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Adresse email
                </label>

                <input
                  type="email"
                  value={formulaire.email}
                  onChange={(e) =>
                    setFormulaire({
                      ...formulaire,
                      email: e.target.value,
                    })
                  }
                  placeholder="Adresse email (facultative)"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-100"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Rôle
                </label>

                <select
                  value={formulaire.role}
                  onChange={(e) =>
                    setFormulaire({
                      ...formulaire,
                      role: e.target.value as FormulaireUtilisateur["role"],
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none focus:border-slate-500"
                >
                  <option value="utilisateur">Utilisateur — consultation</option>
                  <option value="archiviste">Archiviste — gestion des archives</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  {utilisateurModifie
                    ? "Nouveau mot de passe"
                    : "Mot de passe"}
                </label>

                <div className="relative">
                  <LockKeyhole
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />

                  <input
                    type="password"
                    value={formulaire.password}
                    onChange={(e) =>
                      setFormulaire({
                        ...formulaire,
                        password: e.target.value,
                      })
                    }
                    required={!utilisateurModifie}
                    autoComplete="new-password"
                    placeholder={
                      utilisateurModifie
                        ? "Laisser vide pour conserver"
                        : "Mot de passe du compte"
                    }
                    className="w-full rounded-xl border border-slate-200 py-3 pl-9 pr-3.5 text-sm outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-100"
                  />
                </div>

                {utilisateurModifie && (
                  <p className="mt-1.5 text-xs text-slate-400">
                    Laissez vide pour conserver le mot de passe actuel.
                  </p>
                )}
              </div>

              {erreur && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                  {erreur}
                </div>
              )}

              {/* ACTIONS */}
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={fermerModal}
                  disabled={enregistrement}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
                >
                  Annuler
                </button>

                <button
                  type="submit"
                  disabled={enregistrement}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-700 disabled:opacity-60"
                >
                  {enregistrement && (
                    <LoaderCircle size={16} className="animate-spin" />
                  )}

                  {enregistrement
                    ? "Enregistrement..."
                    : utilisateurModifie
                      ? "Enregistrer"
                      : "Créer le compte"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function ArchiveIcon() {
  return <ShieldCheck size={13} />
}
