import { GAME_NAMES, type GameSlug } from "@ranksight/shared";
import { BASE_PATH, LOCALE, t } from "@/lib/i18n";

/**
 * Référencement : adresse du site, textes de présentation et données structurées (schema.org) lues par les moteurs de
 * recherche et les assistants (Google, Bing, ChatGPT…). Tout est rendu côté serveur, dans le HTML de la page.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
/** Accueil de ce site : racine pour le français, /en pour l'anglais */
export const SITE_HOME = `${SITE_URL}${BASE_PATH}`;

/** Adresses d'une page dans les deux langues (chemin sans /en) */
export function localeUrls(path: string): { fr: string; en: string } {
  const p = path === "/" ? "" : path;
  return { fr: `${SITE_URL}${p || "/"}`, en: `${SITE_URL}/en${p}` };
}

/**
 * Adresse canonique de la page et ses versions dans l'autre langue (balises hreflang) : Google montre la version
 * française aux francophones et l'anglaise aux autres, sans les compter comme du contenu en double.
 */
export function pageAlternates(path: string) {
  const { fr, en } = localeUrls(path);
  return { canonical: LOCALE === "en" ? en : fr, languages: { fr, en, "x-default": fr } };
}
export const BRAND = t("RankGuess");
/** Autres noms sous lesquels le jeu est cherché ou cité */
export const BRAND_ALIASES = [t("Rank Guess"), t("RankSight")];
export const SITE_DESCRIPTION =
  t("RankGuess est un jeu de quiz gaming gratuit : regarde un clip de League of Legends, Valorant, Rocket League ou Counter-Strike 2 et devine le rang du joueur. Défis du jour, mode Infini, duels en direct et classements.");

/** Comptes officiels du jeu (réseaux sociaux), séparés par des virgules au moment de la construction du site */
export const SOCIAL_LINKS = (process.env.SITE_SOCIAL_LINKS ?? "").split(",").map((s) => s.trim()).filter((s) => /^https:\/\//.test(s));

/** Données structurées JSON-LD sans risque d'injection (le caractère « < » est échappé) */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Présentation de chaque jeu pour sa page dédiée (/jeux/<jeu>) : rangs à deviner, du plus bas au plus haut */
export const GAME_SEO: Record<GameSlug, { ranks: string[]; intro: string; tip: string; search: string[] }> = {
  lol: {
    ranks: [t("Iron"), t("Bronze"), t("Silver"), t("Gold"), t("Platinum"), t("Emerald"), t("Diamond"), t("Master"), t("Grandmaster"), t("Challenger")],
    intro:
      t("Un teamfight, un 1v1 en lane, un gank : regarde le clip League of Legends et devine l'elo du joueur, d'Iron à Challenger. Le guess the elo version française, avec de vrais joueurs et de vrais rangs."),
    tip: t("Regarde le placement, la gestion des vagues, l'usage des sorts d'invocateur et la réaction aux ganks : c'est là que l'écart entre un Silver et un Diamond se voit."),
    search: [t("guess the elo lol"), t("devine l'elo league of legends"), t("quiz rang lol")],
  },
  valorant: {
    ranks: [t("Iron"), t("Bronze"), t("Silver"), t("Gold"), t("Platinum"), t("Diamond"), t("Ascendant"), t("Immortal"), t("Radiant")],
    intro:
      t("Un retake, un clutch, une ouverture d'Opérateur : regarde le clip Valorant et devine le rang du joueur, d'Iron à Radiant. Le guess the rank Valorant en français, sur de vrais clips classés."),
    tip: t("Le placement du viseur, le counter-strafe, l'usage des compétences et la prise d'information trahissent vite le niveau."),
    search: [t("guess the rank valorant"), t("devine le rang valorant"), t("quiz rang valorant")],
  },
  "rocket-league": {
    ranks: [t("Bronze"), t("Silver"), t("Gold"), t("Platinum"), t("Diamond"), t("Champion"), t("Grand Champion"), t("Supersonic Legend")],
    intro:
      t("Un flip reset, une rotation, un save en dernière seconde : regarde le clip Rocket League et devine le rang du joueur, de Bronze à Supersonic Legend."),
    tip: t("La vitesse de jeu, la gestion du boost, les rotations et la maîtrise aérienne séparent un Platinum d'un Grand Champion."),
    search: [t("guess the rank rocket league"), t("devine le rang rocket league"), t("quiz rang rocket league")],
  },
  cs2: {
    ranks: ["0–4 999", "5 000–9 999", "10 000–14 999", "15 000–19 999", "20 000–24 999", "25 000–29 999", "30 000+"],
    intro:
      t("Un clutch, une ouverture, un retake : regarde le clip Counter-Strike 2 et devine la cote Premier du joueur, de moins de 5 000 à plus de 30 000."),
    tip: t("Le placement du viseur, le contrôle du recul, les utilitaires et la communication des rotations donnent la cote."),
    search: [t("guess the rank cs2"), t("devine le rang cs2"), t("quiz cote premier cs2")],
  },
};

export const gameName = (slug: GameSlug) => GAME_NAMES[slug];

/** Questions fréquentes d'une page de jeu (affichées et décrites en FAQPage) */
export function gameFaq(slug: GameSlug): [string, string][] {
  const name = GAME_NAMES[slug];
  const ranks = GAME_SEO[slug].ranks;
  return [
    [t("Comment jouer à « devine le rang » sur {0} ?", name), t("Regarde un clip de gameplay {0} de quelques secondes à une minute, puis choisis le rang du joueur sur l'échelle ({1} à {2}). Le rang exact rapporte le plus de points, un rang d'écart en rapporte encore.", name, ranks[0], ranks[ranks.length - 1])],
    [t("RankGuess {0} est-il gratuit ?", name), t("Oui. Les défis du jour, le mode Infini, les duels et les classements sont gratuits. Un compte gratuit suffit pour enregistrer ses scores.")],
    [t("Combien de clips {0} par jour ?", name), t("Trois défis {0} chaque jour, les mêmes pour tout le monde, renouvelés à minuit (UTC). Le mode Infini enchaîne les clips sans limite.", name)],
    [t("D'où viennent les clips ?"), t("De joueurs de la communauté qui proposent leurs propres clips avec leur vrai rang, et de vidéos publiques lues avec le lecteur de YouTube ou Medal, créditées à leur auteur. Chaque clip est vérifié par l'équipe avant d'être joué.")],
  ];
}
