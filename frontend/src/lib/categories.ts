export const CATEGORIES_EMISSION = [
  { value: "journal", label: "Journal" },
  { value: "magazine", label: "Magazine" },
  { value: "debat", label: "Débat" },
  { value: "documentaire", label: "Documentaire" },
  { value: "culture", label: "Culture" },
  { value: "sport", label: "Sport" },
  { value: "jeunesse", label: "Jeunesse" },
  { value: "divertissement", label: "Divertissement" },
  { value: "autre", label: "Autre" },
] as const

export type CategorieEmission = (typeof CATEGORIES_EMISSION)[number]["value"]

export function libelleCategorie(valeur: string | null | undefined) {
  return (
    CATEGORIES_EMISSION.find((categorie) => categorie.value === valeur)
      ?.label ?? "Autre"
  )
}
