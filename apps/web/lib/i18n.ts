import dict from "@i18n/dict";

/**
 * Langue du site, fixée à la construction : le site français est servi à la racine, le site anglais est une seconde
 * construction (NEXT_PUBLIC_LOCALE=en) servie sous /en (basePath). Les textes restent écrits en français dans le code :
 * t("Texte français") renvoie sa traduction anglaise (i18n/en.json) sur le site anglais, et le texte lui-même sur le site
 * français (le dictionnaire du site français est vide, il ne pèse rien dans les pages).
 */
export type Locale = "fr" | "en";
export const LOCALE: Locale = process.env.NEXT_PUBLIC_LOCALE === "en" ? "en" : "fr";
/** Préfixe des adresses du site anglais (les liens Next l'ajoutent tout seuls ; à ajouter aux adresses écrites à la main) */
export const BASE_PATH = LOCALE === "en" ? "/en" : "";
/** Format des dates et des nombres */
export const DATE_LOCALE = LOCALE === "en" ? "en-GB" : "fr-FR";
/** Langue Open Graph */
export const OG_LOCALE = LOCALE === "en" ? "en_US" : "fr_FR";

const DICT = dict as Record<string, string>;

/**
 * Traduction d'un texte français ; {0}, {1}… sont remplacés par les valeurs données (mêmes repères dans la traduction,
 * dans l'ordre qui convient à la langue). Texte absent du dictionnaire : affiché tel quel.
 */
export function t(fr: string, ...args: (string | number | null | undefined)[]): string {
  const s = DICT[fr] ?? fr;
  return args.length ? s.replace(/\{(\d+)\}/g, (m, i: string) => (Number(i) < args.length ? String(args[Number(i)] ?? "") : m)) : s;
}

/** Adresse de la même page dans l'autre langue (lien du sélecteur de langue) */
export function otherLocaleHref(pathname: string): string {
  const path = pathname === "/" ? "" : pathname;
  return LOCALE === "en" ? path || "/" : `/en${path}`;
}

/**
 * Site anglais : traduit les textes renvoyés par l'API (messages d'erreur, noms et descriptions des succès et des
 * récompenses, libellés des rangs…) qui figurent mot pour mot dans le dictionnaire. Les autres valeurs (pseudos,
 * identifiants, messages des joueurs) ne correspondent à aucun texte du dictionnaire et restent telles quelles.
 */
export function translateDeep<T>(value: T): T {
  if (LOCALE === "fr") return value;
  if (typeof value === "string") return (DICT[value] ?? value) as T;
  if (Array.isArray(value)) return value.map((v) => translateDeep(v)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = translateDeep(v);
    return out as T;
  }
  return value;
}
