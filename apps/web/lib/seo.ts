import { GAME_NAMES, type GameSlug } from "@ranksight/shared";

/**
 * Référencement : adresse du site, textes de présentation et données structurées (schema.org) lues par les moteurs de
 * recherche et les assistants (Google, Bing, ChatGPT…). Tout est rendu côté serveur, dans le HTML de la page.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
export const BRAND = "RankGuess";
/** Autres noms sous lesquels le jeu est cherché ou cité */
export const BRAND_ALIASES = ["Rank Guess", "RankSight"];
export const SITE_DESCRIPTION =
  "RankGuess est un jeu de quiz gaming gratuit : regarde un clip de League of Legends, Valorant, Rocket League ou Counter-Strike 2 et devine le rang du joueur. Défis du jour, mode Infini, duels en direct et classements.";

/** Comptes officiels du jeu (réseaux sociaux), séparés par des virgules au moment de la construction du site */
export const SOCIAL_LINKS = (process.env.SITE_SOCIAL_LINKS ?? "").split(",").map((s) => s.trim()).filter((s) => /^https:\/\//.test(s));

/** Données structurées JSON-LD sans risque d'injection (le caractère « < » est échappé) */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Présentation de chaque jeu pour sa page dédiée (/jeux/<jeu>) : rangs à deviner, du plus bas au plus haut */
export const GAME_SEO: Record<GameSlug, { ranks: string[]; intro: string; tip: string; search: string[] }> = {
  lol: {
    ranks: ["Iron", "Bronze", "Silver", "Gold", "Platinum", "Emerald", "Diamond", "Master", "Grandmaster", "Challenger"],
    intro:
      "Un teamfight, un 1v1 en lane, un gank : regarde le clip League of Legends et devine l'elo du joueur, d'Iron à Challenger. Le guess the elo version française, avec de vrais joueurs et de vrais rangs.",
    tip: "Regarde le placement, la gestion des vagues, l'usage des sorts d'invocateur et la réaction aux ganks : c'est là que l'écart entre un Silver et un Diamond se voit.",
    search: ["guess the elo lol", "devine l'elo league of legends", "quiz rang lol"],
  },
  valorant: {
    ranks: ["Iron", "Bronze", "Silver", "Gold", "Platinum", "Diamond", "Ascendant", "Immortal", "Radiant"],
    intro:
      "Un retake, un clutch, une ouverture d'Opérateur : regarde le clip Valorant et devine le rang du joueur, d'Iron à Radiant. Le guess the rank Valorant en français, sur de vrais clips classés.",
    tip: "Le placement du viseur, le counter-strafe, l'usage des compétences et la prise d'information trahissent vite le niveau.",
    search: ["guess the rank valorant", "devine le rang valorant", "quiz rang valorant"],
  },
  "rocket-league": {
    ranks: ["Bronze", "Silver", "Gold", "Platinum", "Diamond", "Champion", "Grand Champion", "Supersonic Legend"],
    intro:
      "Un flip reset, une rotation, un save en dernière seconde : regarde le clip Rocket League et devine le rang du joueur, de Bronze à Supersonic Legend.",
    tip: "La vitesse de jeu, la gestion du boost, les rotations et la maîtrise aérienne séparent un Platinum d'un Grand Champion.",
    search: ["guess the rank rocket league", "devine le rang rocket league", "quiz rang rocket league"],
  },
  cs2: {
    ranks: ["0–4 999", "5 000–9 999", "10 000–14 999", "15 000–19 999", "20 000–24 999", "25 000–29 999", "30 000+"],
    intro:
      "Un clutch, une ouverture, un retake : regarde le clip Counter-Strike 2 et devine la cote Premier du joueur, de moins de 5 000 à plus de 30 000.",
    tip: "Le placement du viseur, le contrôle du recul, les utilitaires et la communication des rotations donnent la cote.",
    search: ["guess the rank cs2", "devine le rang cs2", "quiz cote premier cs2"],
  },
};

export const gameName = (slug: GameSlug) => GAME_NAMES[slug];

/** Questions fréquentes d'une page de jeu (affichées et décrites en FAQPage) */
export function gameFaq(slug: GameSlug): [string, string][] {
  const name = GAME_NAMES[slug];
  const ranks = GAME_SEO[slug].ranks;
  return [
    [`Comment jouer à « devine le rang » sur ${name} ?`, `Regarde un clip de gameplay ${name} de quelques secondes à une minute, puis choisis le rang du joueur sur l'échelle (${ranks[0]} à ${ranks[ranks.length - 1]}). Le rang exact rapporte le plus de points, un rang d'écart en rapporte encore.`],
    [`RankGuess ${name} est-il gratuit ?`, "Oui. Les défis du jour, le mode Infini, les duels et les classements sont gratuits. Un compte gratuit suffit pour enregistrer ses scores."],
    [`Combien de clips ${name} par jour ?`, `Trois défis ${name} chaque jour, les mêmes pour tout le monde, renouvelés à minuit (UTC). Le mode Infini enchaîne les clips sans limite.`],
    ["D'où viennent les clips ?", "De joueurs de la communauté qui proposent leurs propres clips avec leur vrai rang, et de vidéos publiques lues avec le lecteur de YouTube ou Medal, créditées à leur auteur. Chaque clip est vérifié par l'équipe avant d'être joué."],
  ];
}
