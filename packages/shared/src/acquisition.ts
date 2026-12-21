import { z } from "zod";
import { GameDto, PlayableClipDto, RankDto } from "./schemas.js";

/**
 * Faire venir de nouveaux joueurs : essai sans compte et parrainage.
 *
 * Essai sans compte : un visiteur joue les défis du jour de la veille d'un jeu (réponses déjà connues de tous ceux qui
 * les ont joués), jamais ceux d'aujourd'hui ni des jours suivants. Rien n'est enregistré : ni score, ni XP, ni classement.
 */
export const TryClipDto = PlayableClipDto.omit({ playToken: true, mode: true });
export type TryClipDto = z.infer<typeof TryClipDto>;

export const TryOverviewDto = z.object({
  game: GameDto.omit({ ranks: true }),
  /** Jour des défis proposés (AAAA-MM-JJ), null s'il n'y en a aucun */
  date: z.string().nullable(),
  clips: z.array(TryClipDto),
});
export type TryOverviewDto = z.infer<typeof TryOverviewDto>;

export const TryAnswerInput = z.object({ clipId: z.string().uuid(), rankId: z.string().uuid() });
export type TryAnswerInput = z.infer<typeof TryAnswerInput>;

export const TryResultDto = z.object({
  correctRank: RankDto,
  guessedRank: RankDto,
  distance: z.number().int(),
  score: z.number().int(),
  communityDistribution: z.record(z.string(), z.number()),
});
export type TryResultDto = z.infer<typeof TryResultDto>;

/**
 * Parrainage : un joueur partage son lien (/r/<pseudo>). Le nouveau joueur qui s'inscrit avec ce lien (dans les
 * REFERRAL_CLAIM_DAYS jours suivant la création de son compte) est relié à son parrain. Dès qu'il a confirmé son adresse
 * email et donné REFERRAL_REQUIRED_ANSWERS réponses (dans les REFERRAL_QUALIFY_DAYS jours), les deux reçoivent des jours
 * de VIP (réglables ; le parrain dans la limite d'un nombre de filleuls récompensés par période de 30 jours).
 */
export const REFERRAL_REQUIRED_ANSWERS = 10;
export const REFERRAL_CLAIM_DAYS = 7;
export const REFERRAL_QUALIFY_DAYS = 60;

/** Code de parrainage : le pseudo du parrain */
export const ReferralCode = z.string().trim().min(3).max(32).regex(/^[\p{L}\p{N}_.-]+$/u, "Code de parrainage invalide.");
export const SetReferrerInput = z.object({ code: ReferralCode });
export type SetReferrerInput = z.infer<typeof SetReferrerInput>;

export const ReferralSummaryDto = z.object({
  /** Parrainage activé (jours de VIP prévus pour le parrain ou le filleul) */
  enabled: z.boolean(),
  /** Code à mettre dans le lien /r/<code> */
  code: z.string(),
  /** Filleuls inscrits avec le lien */
  invited: z.number().int(),
  /** Filleuls qui ont rempli les conditions (récompense distribuée) */
  rewarded: z.number().int(),
  /** Filleuls inscrits qui n'ont pas encore rempli les conditions */
  pending: z.number().int(),
  vipDays: z.number().int(),
  friendVipDays: z.number().int(),
  monthlyLimit: z.number().int(),
  /** Récompenses de parrain reçues ces 30 derniers jours */
  rewardedLast30Days: z.number().int(),
  requiredAnswers: z.number().int(),
  /** Pseudo du parrain de ce joueur, s'il en a un */
  referredBy: z.string().nullable(),
});
export type ReferralSummaryDto = z.infer<typeof ReferralSummaryDto>;

/** Ce que voit le visiteur qui ouvre un lien de parrainage */
export const ReferralInviterDto = z.object({
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  /** Jours de VIP offerts au nouveau joueur (0 : aucun), après ce nombre de réponses (adresse email confirmée) */
  friendVipDays: z.number().int(),
  requiredAnswers: z.number().int(),
});
export type ReferralInviterDto = z.infer<typeof ReferralInviterDto>;
