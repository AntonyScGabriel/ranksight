import { z } from "zod";
import { CLIP_MAX_SEC, CLIP_MIN_SEC, type GameSlug } from "./schemas.js";

/**
 * Recherche de clips sur Twitch, Reddit et YouTube, par leurs API officielles uniquement (Medal n'a pas d'API publique et
 * ses conditions interdisent la collecte automatique). Rien n'est jamais téléchargé.
 * - Twitch et Reddit : l'auteur reçoit une demande d'accord avec un lien d'invitation, et seul un clip qu'il propose
 *   lui-même entre dans RankSight.
 * - YouTube : vidéos publiques et intégrables où le joueur demande de deviner son rang (« guess my rank »), rang dévoilé
 *   dans la vidéo. L'administration peut les ajouter directement : la vidéo est lue avec le lecteur intégré de YouTube
 *   (passage choisi, comme un clip proposé par un lien) et son auteur est crédité après la réponse des joueurs.
 */

export const SCOUT_SOURCES = ["TWITCH", "REDDIT", "YOUTUBE"] as const;
export const ScoutSource = z.enum(SCOUT_SOURCES);
export type ScoutSource = z.infer<typeof ScoutSource>;

export const SCOUT_STATUSES = ["NEW", "CONTACTED", "SUBMITTED", "IMPORTED", "DECLINED", "DISMISSED"] as const;
export const ScoutStatus = z.enum(SCOUT_STATUSES);
export type ScoutStatus = z.infer<typeof ScoutStatus>;

export const SCOUT_STATUS_LABEL: Record<ScoutStatus, string> = {
  NEW: "À contacter",
  CONTACTED: "Demande envoyée",
  SUBMITTED: "Proposé par l'auteur",
  IMPORTED: "Ajouté directement",
  DECLINED: "Refusé / sans réponse",
  DISMISSED: "Écarté",
};

export const SCOUT_SOURCE_LABEL: Record<ScoutSource, string> = { TWITCH: "Twitch", REDDIT: "Reddit", YOUTUBE: "YouTube" };

/** Où chercher pour chaque jeu : catégorie Twitch (identifiant Helix), subreddits et recherches YouTube */
export const SCOUT_GAME_SOURCES: Record<GameSlug, { twitchGameId: string; subreddits: string[]; youtubeQueries: string[] }> = {
  lol: { twitchGameId: "21779", subreddits: ["leagueoflegends"], youtubeQueries: ["guess my rank league of legends", "guess my elo lol", "devine mon elo lol"] },
  "rocket-league": { twitchGameId: "30921", subreddits: ["RocketLeague"], youtubeQueries: ["guess my rank rocket league", "devine mon rang rocket league"] },
  valorant: { twitchGameId: "516575", subreddits: ["VALORANT"], youtubeQueries: ["guess my rank valorant", "devine mon rang valorant"] },
  cs2: { twitchGameId: "32399", subreddits: ["GlobalOffensive"], youtubeQueries: ["guess my rank cs2", "guess my premier rating cs2"] },
};

/** Vidéo YouTube trouvée : jusqu'à 3 minutes (format court) ; l'administration choisit un passage de 5 s à 1 min */
export const SCOUT_YOUTUBE_MAX_SEC = 180;

/** Code du lien d'invitation (base64url, 24 octets aléatoires) */
export const ScoutInviteCode = z.string().regex(/^[A-Za-z0-9_-]{32}$/, "Invitation invalide.");

/** Clip trouvé, ramené à une forme commune quelle que soit la source */
export type ScoutFound = {
  source: ScoutSource;
  externalId: string;
  url: string;
  title: string;
  authorName: string;
  authorUrl: string;
  /** Identifiant stable de l'auteur (identifiant de connexion Twitch et pseudo Reddit en minuscules, chaîne YouTube) */
  authorKey: string;
  /** Twitch : identifiant de la chaîne et statut (« partner » = chaîne partenaire, souvent connue) */
  authorId?: string;
  authorType?: string;
  thumbnailUrl: string | null;
  language: string | null;
  durationSec: number | null;
  views: number;
  publishedAt: Date;
};

/** Raisons d'exclure définitivement un auteur : caméra sur ses clips, créateur connu, autre */
export const SCOUT_EXCLUDE_REASONS = ["CAMERA", "KNOWN", "OTHER"] as const;
export const ScoutExcludeReason = z.enum(SCOUT_EXCLUDE_REASONS);
export type ScoutExcludeReason = z.infer<typeof ScoutExcludeReason>;
export const SCOUT_EXCLUDE_REASON_LABEL: Record<ScoutExcludeReason, string> = {
  CAMERA: "Caméra sur ses clips",
  KNOWN: "Créateur connu",
  OTHER: "Autre",
};

export const ScoutExcludedAuthorDto = z.object({
  id: z.string().uuid(),
  source: ScoutSource,
  authorName: z.string(),
  authorKey: z.string(),
  reason: ScoutExcludeReason,
  createdAt: z.string(),
});
export type ScoutExcludedAuthorDto = z.infer<typeof ScoutExcludedAuthorDto>;

/**
 * Chaîne trop connue pour être contactée : partenaire Twitch (si demandé) ou trop d'abonnés.
 * `followers` null : nombre inconnu (l'API ne l'a pas donné), seul le statut de partenaire compte alors.
 */
export function tooKnown(f: Pick<ScoutFound, "authorType">, followers: number | null, opts: { excludePartners: boolean; maxFollowers: number }): boolean {
  if (opts.excludePartners && f.authorType === "partner") return true;
  return opts.maxFollowers > 0 && followers !== null && followers > opts.maxFollowers;
}

export type ScoutFilters = {
  minViews: number;
  /** Langues acceptées (Twitch) ; vide = toutes */
  languages: string[];
};

/** Clip Twitch tel que renvoyé par Helix « Get Clips » (champs utilisés) */
export type TwitchClip = {
  id: string; url: string; broadcaster_id: string; broadcaster_name: string; creator_name: string; game_id: string;
  language: string; title: string; view_count: number; created_at: string; thumbnail_url: string; duration: number;
};

/** Post Reddit (listing « top »), champs utilisés */
export type RedditPost = {
  id: string; name?: string; title: string; author: string; permalink: string; url?: string; score: number; created_utc: number;
  is_video?: boolean; over_18?: boolean; stickied?: boolean; removed_by_category?: string | null; thumbnail?: string;
  media?: { reddit_video?: { duration?: number } } | null;
};

/** Vidéo YouTube (Data API v3 « videos.list », parties snippet, contentDetails, statistics, status), champs utilisés */
export type YouTubeVideo = {
  id: string;
  snippet: {
    title: string; channelId: string; channelTitle: string; publishedAt: string; liveBroadcastContent?: string;
    defaultAudioLanguage?: string; defaultLanguage?: string; thumbnails?: Record<string, { url: string } | undefined>;
  };
  contentDetails: { duration: string };
  statistics?: { viewCount?: string };
  status?: { embeddable?: boolean; privacyStatus?: string; madeForKids?: boolean };
};

/** Durée ISO 8601 de YouTube (« PT1M5S », « PT45S », « P0D ») → secondes ; null si illisible */
export function isoDurationSec(d: string): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(d);
  if (!m) return null;
  return Number(m[1] ?? 0) * 86_400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0);
}

/**
 * Le titre demande de deviner le rang du joueur (« guess my rank », « devine mon elo », « what rank am I »…) : le rang est
 * alors dévoilé dans la vidéo (fin, description ou commentaire épinglé) et n'apparaît pas dans le titre.
 */
const GUESS_WORDS = /\b(guess (my|the|his|her|their) (rank|elo|rating|premier)|guess (the )?rank|devine(z)? (mon|le|son) (rang|elo|niveau)|quel (est )?(mon|son) (rang|elo)|what (rank|elo) (am i|is (he|she|this))|what s my (rank|elo)|rank guess(ing|er)?)\b/;

export function asksForRank(title: string): boolean {
  return GUESS_WORDS.test(fold(title).replace(/[^a-z0-9]+/g, " "));
}

/** Vidéo YouTube → candidat ; null si elle n'est pas publique, pas intégrable, en direct ou destinée aux enfants */
export function fromYouTube(v: YouTubeVideo): ScoutFound | null {
  if (v.status && (v.status.embeddable === false || (v.status.privacyStatus && v.status.privacyStatus !== "public") || v.status.madeForKids)) return null;
  if (v.snippet.liveBroadcastContent && v.snippet.liveBroadcastContent !== "none") return null;
  const t = v.snippet.thumbnails ?? {};
  const lang = v.snippet.defaultAudioLanguage ?? v.snippet.defaultLanguage ?? null;
  return {
    source: "YOUTUBE",
    externalId: v.id.slice(0, 120),
    url: `https://www.youtube.com/watch?v=${v.id}`,
    title: v.snippet.title.trim().slice(0, 300) || "(sans titre)",
    authorName: v.snippet.channelTitle.slice(0, 100) || "Chaîne YouTube",
    authorUrl: `https://www.youtube.com/channel/${encodeURIComponent(v.snippet.channelId)}`,
    authorKey: v.snippet.channelId.slice(0, 100),
    thumbnailUrl: (t.medium ?? t.high ?? t.default)?.url ?? null,
    language: lang ? lang.toLowerCase() : null,
    durationSec: isoDurationSec(v.contentDetails.duration),
    views: Number(v.statistics?.viewCount ?? 0) || 0,
    publishedAt: new Date(v.snippet.publishedAt),
  };
}

/**
 * Clip Twitch → candidat. L'auteur à contacter est la chaîne filmée (broadcaster), jamais le spectateur qui a créé le clip.
 * `logins` : identifiant de connexion de chaque chaîne (Helix « Get Users »), pour l'adresse de la chaîne.
 */
export function fromTwitch(c: TwitchClip, logins: Map<string, string>, types: Map<string, string> = new Map()): ScoutFound {
  const login = (logins.get(c.broadcaster_id) ?? c.broadcaster_name).toLowerCase();
  return {
    source: "TWITCH",
    externalId: c.id.slice(0, 120),
    url: c.url,
    title: c.title.trim().slice(0, 300) || "(sans titre)",
    authorName: c.broadcaster_name.slice(0, 100),
    authorUrl: `https://www.twitch.tv/${encodeURIComponent(login)}`,
    authorKey: login.slice(0, 100),
    authorId: c.broadcaster_id,
    authorType: types.get(c.broadcaster_id) ?? "",
    thumbnailUrl: c.thumbnail_url || null,
    language: c.language || null,
    durationSec: c.duration,
    views: c.view_count,
    publishedAt: new Date(c.created_at),
  };
}

/** Post vidéo Reddit → candidat ; null si ce n'est pas une vidéo hébergée par Reddit ou s'il est à écarter */
export function fromReddit(p: RedditPost): ScoutFound | null {
  if (!p.is_video || p.over_18 || p.stickied || p.removed_by_category) return null;
  if (!p.author || p.author === "[deleted]" || p.author === "AutoModerator") return null;
  const duration = p.media?.reddit_video?.duration;
  return {
    source: "REDDIT",
    externalId: p.id.slice(0, 120),
    url: `https://www.reddit.com${p.permalink}`,
    title: p.title.trim().slice(0, 300) || "(sans titre)",
    authorName: p.author.slice(0, 100),
    authorUrl: `https://www.reddit.com/user/${encodeURIComponent(p.author)}`,
    authorKey: p.author.toLowerCase().slice(0, 100),
    thumbnailUrl: p.thumbnail?.startsWith("https://") ? p.thumbnail : null,
    language: null,
    durationSec: typeof duration === "number" ? duration : null,
    views: p.score,
    publishedAt: new Date(p.created_utc * 1000),
  };
}

/**
 * Titre qui annonce une caméra du joueur ou un contenu hors partie (réaction, discussion) : seul le gameplay est retenu.
 * Les métadonnées ne disent pas toujours s'il y a une caméra : l'administration vérifie aussi la vignette avant d'écrire.
 */
const CAMERA_WORDS = /\b(cam|camera|facecam|webcam|face ?reveal|reaction|reacts?|react(?:ing|ion)?|irl|just ?chatting|podcast|chat ?reacts?)\b/;

export function mentionsCamera(title: string): boolean {
  return CAMERA_WORDS.test(fold(title).replace(/[^a-z0-9]+/g, " "));
}

/**
 * Garde les clips jouables dans RankSight (durée 5 à 60 s ; vidéo YouTube jusqu'à 3 min, dont un passage sera choisi),
 * assez vus, dans une langue acceptée et sans caméra annoncée
 */
export function keepFound(f: ScoutFound, filters: ScoutFilters): boolean {
  if (mentionsCamera(f.title)) return false;
  const max = f.source === "YOUTUBE" ? SCOUT_YOUTUBE_MAX_SEC : CLIP_MAX_SEC;
  if (f.durationSec === null || f.durationSec < CLIP_MIN_SEC || f.durationSec > max) return false;
  if (f.views < filters.minViews) return false;
  if (filters.languages.length && f.language && !filters.languages.includes(f.language.toLowerCase().slice(0, 2))) return false;
  return true;
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Rang cité dans le titre (nom d'un palier du jeu en mot entier), le plus long d'abord ; null si aucun */
export function rankHint(title: string, tiers: string[]): string | null {
  const t = ` ${fold(title).replace(/[^a-z0-9]+/g, " ")} `;
  const sorted = [...new Set(tiers)].sort((a, b) => b.length - a.length);
  for (const tier of sorted) {
    const k = fold(tier).replace(/[^a-z0-9]+/g, " ").trim();
    if (k && t.includes(` ${k} `)) return tier;
  }
  return null;
}

/** Classement de la sélection quotidienne : popularité (log) et fraîcheur (seuls les clips au rang connu sont classés) */
export function scoutScore(f: ScoutFound, now = new Date()): number {
  const ageDays = Math.max(0, (now.getTime() - f.publishedAt.getTime()) / 86_400_000);
  return Math.log10(Math.max(0, f.views) + 1) - Math.min(1, ageDays / 7);
}

export type ScoutMessageInput = {
  source: ScoutSource;
  authorName: string;
  title: string;
  url: string;
  gameName: string;
  language: string | null;
  inviteUrl: string;
};

/** Demande d'accord envoyée à l'auteur : en français pour une chaîne francophone, en anglais sinon */
export function scoutMessage(m: ScoutMessageInput): { subject: string; body: string; lang: "fr" | "en" } {
  const fr = (m.language ?? "").toLowerCase().startsWith("fr");
  if (fr) {
    return {
      lang: "fr",
      subject: "Ton clip sur RankSight ?",
      body: [
        `Salut ${m.authorName},`,
        "",
        `Je gère RankSight (ranksight.fr), un jeu où l'on devine le rang d'un joueur en regardant un clip de ${m.gameName}. Ton clip « ${m.title} » m'a plu : ${m.url}`,
        "",
        "Est-ce que tu serais d'accord pour qu'il apparaisse dans le jeu ? Si oui, tu peux le proposer toi-même ici, en indiquant ton vrai rang :",
        m.inviteUrl,
        "",
        "Seul le gameplay est utilisé : si ta caméra apparaît sur le clip, envoie une version sans caméra. Le clip s'envoie en fichier vidéo, ou avec un lien YouTube ou Medal. Tu restes l'auteur, tu peux le retirer quand tu veux depuis « Mes clips », et rien n'est utilisé sans ton envoi. La reprise sur nos réseaux sociaux est un choix à part, que tu peux laisser décoché.",
        "",
        "Si ça ne t'intéresse pas, pas de souci : sans réponse de ta part, je n'utilise pas ton clip.",
        "",
        "Merci et bonne game !",
      ].join("\n"),
    };
  }
  return {
    lang: "en",
    subject: "Your clip on RankSight?",
    body: [
      `Hi ${m.authorName},`,
      "",
      `I run RankSight (ranksight.fr), a game where players guess someone's rank by watching a ${m.gameName} clip. I really liked your clip "${m.title}": ${m.url}`,
      "",
      "Would you be OK with it appearing in the game? If so, you can submit it yourself here and tell us your real rank:",
      m.inviteUrl,
      "",
      "Only gameplay is used: if your webcam shows in the clip, please send a version without it. You can upload the video file or use a YouTube or Medal link. You stay the owner, you can remove it any time from \"My clips\", and nothing is used unless you submit it. Being featured on our social media is a separate choice you can leave unticked.",
      "",
      "If you're not interested, no worries: without an answer from you, I won't use your clip.",
      "",
      "Thanks and GG!",
    ].join("\n"),
  };
}

/** Messagerie Reddit avec le message prérempli : l'administrateur n'a plus qu'à cliquer sur « Envoyer » */
export function redditComposeUrl(author: string, subject: string, body: string): string {
  const q = new URLSearchParams({ to: author, subject, message: body });
  return `https://www.reddit.com/message/compose/?${q.toString()}`;
}

export const ScoutCandidateDto = z.object({
  id: z.string().uuid(),
  source: ScoutSource,
  game: z.object({ slug: z.string(), name: z.string() }),
  url: z.string(),
  title: z.string(),
  authorName: z.string(),
  authorUrl: z.string(),
  thumbnailUrl: z.string().nullable(),
  language: z.string().nullable(),
  durationSec: z.number().nullable(),
  views: z.number().int(),
  publishedAt: z.string(),
  rankHint: z.string().nullable(),
  /** Vidéo YouTube publique : ajout direct possible (lecteur intégré, passage choisi, auteur crédité) */
  importable: z.boolean(),
  shortlistedOn: z.string().nullable(),
  status: ScoutStatus,
  contactedAt: z.string().nullable(),
  answeredAt: z.string().nullable(),
  clipId: z.string().nullable(),
  note: z.string().nullable(),
});
export type ScoutCandidateDto = z.infer<typeof ScoutCandidateDto>;

export const ScoutOverviewDto = z.object({
  sources: z.object({ twitch: z.boolean(), reddit: z.boolean(), youtube: z.boolean() }),
  dailyEnabled: z.boolean(),
  perGame: z.number().int(),
  days: z.number().int(),
  maxClips: z.number().int(),
  lastRun: z
    .object({ startedAt: z.string(), finishedAt: z.string().nullable(), found: z.number(), added: z.number(), shortlisted: z.number(), errors: z.string().nullable(), manual: z.boolean() })
    .nullable(),
  counts: z.record(ScoutStatus, z.number()),
});
export type ScoutOverviewDto = z.infer<typeof ScoutOverviewDto>;

export const ScoutMessageDto = z.object({
  subject: z.string(),
  body: z.string(),
  lang: z.enum(["fr", "en"]),
  inviteUrl: z.string(),
  /** Reddit : messagerie préremplie (un clic). Twitch : page de la chaîne, le message est copié avant de l'ouvrir */
  contactUrl: z.string(),
  prefilled: z.boolean(),
});
export type ScoutMessageDto = z.infer<typeof ScoutMessageDto>;

/** Ce que voit l'auteur qui ouvre le lien d'invitation */
export const ScoutInvitationDto = z.object({
  game: z.object({ id: z.string().uuid(), slug: z.string(), name: z.string() }),
  title: z.string(),
  url: z.string(),
  source: ScoutSource,
});
export type ScoutInvitationDto = z.infer<typeof ScoutInvitationDto>;

/**
 * Ajout direct d'une vidéo YouTube repérée : rang vérifié dans la vidéo par l'administration, passage joué (début et
 * durée de 5 s à 1 min), difficulté et pseudo en jeu facultatif
 */
export const ScoutImportInput = z.object({
  rankId: z.string().uuid(),
  startSec: z.number().int().min(0).max(SCOUT_YOUTUBE_MAX_SEC),
  durationSec: z.number().min(CLIP_MIN_SEC).max(CLIP_MAX_SEC),
  difficulty: z.number().int().min(1).max(5).default(3),
  inGamePseudo: z.string().trim().min(1).max(32).optional(),
});
export type ScoutImportInput = z.infer<typeof ScoutImportInput>;
