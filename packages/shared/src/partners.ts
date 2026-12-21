import { z } from "zod";

/**
 * Streamers partenaires : un streamer Twitch dont plusieurs clips ont été repérés (rang cité dans le titre) reçoit un seul
 * message privé Twitch, envoyé depuis le compte Twitch de l'équipe, avec un lien vers une page où il se connecte avec Twitch,
 * choisit ses clips et donne son accord. Les clips choisis sont alors téléchargés par l'API officielle de Twitch (avec son
 * autorisation) et attendent la validation de l'équipe. Sans réponse, rien n'est utilisé et il n'est jamais relancé.
 */

/** Longueur maximale d'un message privé Twitch à quelqu'un qui n'a jamais écrit à l'expéditeur */
export const PARTNER_WHISPER_MAX = 500;
/** Clips acceptés en une fois au plus */
export const PARTNER_MAX_CLIPS = 30;

export const PartnerInviteStatus = z.enum(["SENT", "FAILED", "ACCEPTED", "DECLINED"]);
export type PartnerInviteStatus = z.infer<typeof PartnerInviteStatus>;
export const PARTNER_STATUS_LABEL: Record<PartnerInviteStatus, string> = {
  SENT: "Message envoyé",
  FAILED: "Message refusé par Twitch",
  ACCEPTED: "Accord donné",
  DECLINED: "Refusé",
};

export const PartnerCode = z.string().regex(/^[A-Za-z0-9_-]{32}$/, "Lien invalide.");

export type PartnerMessageInput = { name: string; clipCount: number; games: string[]; url: string; language: string | null };

/**
 * Message privé envoyé au streamer, en français pour une chaîne francophone et en anglais sinon ; toujours au plus
 * 500 caractères (limite de Twitch pour un premier message). Dit clairement qu'en l'absence de réponse rien n'est utilisé.
 */
export function partnerMessage(m: PartnerMessageInput): { text: string; lang: "fr" | "en" } {
  const fr = (m.language ?? "").toLowerCase().startsWith("fr");
  const games = m.games.slice(0, 2).join(" / ");
  const text = fr
    ? `Salut ${m.name} ! Je fais RankGuess, un jeu gratuit où l'on devine le rang d'un joueur sur un clip. ${m.clipCount} de tes clips ${games} seraient parfaits. Tu acceptes qu'on les utilise, avec ton nom affiché ? Tu choisis les clips et tu valides en 1 clic ici : ${m.url} . Sans réponse, rien n'est utilisé et je ne te relancerai pas. Merci !`
    : `Hi ${m.name}! I make RankGuess, a free game where you guess a player's rank from a clip. ${m.clipCount} of your ${games} clips would be perfect for it. Would you let us use them, with your name shown? You pick the clips and confirm in 1 click here: ${m.url} . No reply means nothing is used and I won't message you again. Thanks!`;
  return { text: text.length > PARTNER_WHISPER_MAX ? text.slice(0, PARTNER_WHISPER_MAX) : text, lang: fr ? "fr" : "en" };
}

/** Ce que voit le streamer sur la page du lien */
export const PartnerInvitationDto = z.object({
  streamer: z.object({ name: z.string(), login: z.string(), url: z.string() }),
  status: PartnerInviteStatus,
  importedClips: z.number().int(),
  clips: z.array(
    z.object({
      id: z.string().uuid(),
      title: z.string(),
      url: z.string(),
      thumbnailUrl: z.string().nullable(),
      durationSec: z.number().nullable(),
      rankHint: z.string().nullable(),
      game: z.object({ slug: z.string(), name: z.string() }),
    }),
  ),
});
export type PartnerInvitationDto = z.infer<typeof PartnerInvitationDto>;

/** Accord du streamer : session ouverte par sa connexion Twitch, clips choisis, conditions acceptées */
export const PartnerAcceptInput = z.object({
  session: z.string().regex(/^[A-Za-z0-9_-]{32}$/),
  clipIds: z.array(z.string().uuid()).min(1, "Choisis au moins un clip.").max(PARTNER_MAX_CLIPS),
  acceptTerms: z.literal(true, { message: "Accepte les conditions pour continuer." }),
});
export type PartnerAcceptInput = z.infer<typeof PartnerAcceptInput>;

export const PartnerAcceptResult = z.object({ imported: z.number().int(), failed: z.number().int() });
export type PartnerAcceptResult = z.infer<typeof PartnerAcceptResult>;

/** Administration : compte Twitch d'envoi, envois automatiques et suivi des demandes */
export const PartnerOverviewDto = z.object({
  sender: z.object({ connected: z.boolean(), login: z.string().nullable() }),
  twitchReady: z.boolean(),
  daily: z.boolean(),
  perDay: z.number().int(),
  minClips: z.number().int(),
  sentToday: z.number().int(),
  eligible: z.number().int(),
  invites: z.array(
    z.object({
      id: z.string().uuid(),
      login: z.string(),
      displayName: z.string(),
      status: PartnerInviteStatus,
      clipCount: z.number().int(),
      importedClips: z.number().int(),
      sentAt: z.string().nullable(),
      answeredAt: z.string().nullable(),
      error: z.string().nullable(),
    }),
  ),
});
export type PartnerOverviewDto = z.infer<typeof PartnerOverviewDto>;
