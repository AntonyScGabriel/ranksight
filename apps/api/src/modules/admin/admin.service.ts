import { PromoService } from "../promo/promo.service.js";
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type { z } from "zod";
import { PrismaService } from "../../prisma/prisma.service.js";
import { AuditService } from "../../common/audit/audit.module.js";
import { assertCanManage, assertCanSetRole } from "../../common/staff-policy.js";
import { KEY_PATTERN, StorageService, type UploadContentType } from "../storage/storage.service.js";
import { clipLinkUrl, clipVideo } from "../clips/clip-video.js";
import { AchievementEngine } from "../achievements/achievement-engine.service.js";
import { ClipRemovalService } from "../clips/clip-removal.service.js";
import { ClipsService, todayUtc } from "../clips/clips.service.js";
import { ClipProcessingService } from "../clips/clip-processing.service.js";
import { ClipLinkCheckService } from "../clips/clip-link-check.service.js";
import { LinkClipsService } from "../clips/link-clips.service.js";
import { UsersService } from "../users/users.module.js";
import { TokenService } from "../auth/token.service.js";
import { vipStatus } from "../shop/vip.js";
import { LeaderboardsService } from "../leaderboards/leaderboards.service.js";
import { CosmeticsService } from "../cosmetics/cosmetics.service.js";
import { PushService } from "../notifications/notifications.module.js";
import type { ClipLinkProvider, ClipStatus, Prisma, ReportStatus } from "../../generated/prisma/client.js";
import type {
  AchievementBody, ClipKindFilter, CreateClipBody, CreateLinkClipBody, ResolveReportBody, ReviewClipBody, ScheduleDailyBody, UpdateUserBody,
} from "./admin.dto.js";
import { DAILY_PER_GAME, ROOM_DEFAULT_ROUNDS, ROOM_MODES, modeSettings, parseClipLink, pseudoKey, roomClipsNeeded, tiktokProfileUrl } from "@ranksight/shared";

type ClipKind = NonNullable<z.infer<typeof ClipKindFilter>>;
/** Filtre « Source » : fichier envoyé, lien YouTube, lien Medal, vidéo d'un lien plus en ligne */
const KIND_WHERE: Record<ClipKind, Prisma.ClipWhereInput> = {
  FILE: { linkProvider: null },
  YOUTUBE: { linkProvider: "YOUTUBE" },
  MEDAL: { linkProvider: "MEDAL" },
  TIKTOK: { linkProvider: "TIKTOK" },
  UNAVAILABLE: { linkProvider: { not: null }, linkUnavailableAt: { not: null } },
};

const PAGE = 25;
const paginate = (page: number) => ({ take: PAGE, skip: (Math.max(page, 1) - 1) * PAGE });

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly promo: PromoService,
    private readonly achievements: AchievementEngine,
    private readonly removal: ClipRemovalService,
    private readonly clips: ClipsService,
    private readonly processing: ClipProcessingService,
    private readonly users: UsersService,
    private readonly tokens: TokenService,
    private readonly leaderboards: LeaderboardsService,
    private readonly cosmetics: CosmeticsService,
    private readonly push: PushService,
    private readonly linkCheck: ClipLinkCheckService,
    private readonly linkClips: LinkClipsService,
  ) {}

  async overview() {
    const dayAgo = new Date(Date.now() - 86_400_000);
    const [users, dau, guesses24h, clipsByStatus, openReports, premium, games, triaged, newSuggestions] = await Promise.all([
      this.prisma.user.count({ where: { status: "ACTIVE" } }),
      this.prisma.guess.groupBy({ by: ["userId"], where: { createdAt: { gte: dayAgo } } }).then((r) => r.length),
      this.prisma.guess.count({ where: { createdAt: { gte: dayAgo } } }),
      this.prisma.clip.groupBy({ by: ["status"], where: { deletedAt: null }, _count: true }),
      this.prisma.report.count({ where: { status: "OPEN" } }),
      this.prisma.subscription.count({ where: { status: { in: ["ACTIVE", "TRIALING"] }, currentPeriodEnd: { gt: new Date() } } }),
      this.prisma.$queryRaw<{ slug: string; name: string; guesses: bigint; avg_distance: number; approved_clips: bigint; system_lobbies: bigint }[]>`
        SELECT g.slug, g.name, COUNT(gu.id) AS guesses, COALESCE(AVG(gu.distance), 0)::float AS avg_distance,
          (SELECT COUNT(*) FROM clips a WHERE a.game_id = g.id AND a.status = 'APPROVED' AND a.deleted_at IS NULL) AS approved_clips,
          (SELECT COUNT(*) FROM rooms r WHERE r.game_id = g.id AND r.status = 'LOBBY' AND r.system_slot IS NOT NULL) AS system_lobbies
        FROM games g LEFT JOIN clips c ON c.game_id = g.id LEFT JOIN guesses gu ON gu.clip_id = c.id
        WHERE g.is_active
        GROUP BY g.id, g.slug, g.name, g.sort_order ORDER BY g.sort_order`,
      this.prisma.clip.count({ where: { status: "PENDING_REVIEW", deletedAt: null, triageDecision: { not: null } } }),
      this.prisma.suggestion.count({ where: { status: "NEW" } }),
    ]);
    // Clips à lien dont la vidéo n'est plus en ligne chez YouTube / Medal : à supprimer
    const unavailableLinks = await this.prisma.clip.count({ where: { deletedAt: null, ...KIND_WHERE.UNAVAILABLE } });
    return {
      users, dau, guesses24h, openReports, premium,
      conversionRate: users ? premium / users : 0,
      clips: Object.fromEntries(clipsByStatus.map((c) => [c.status, c._count])),
      /** Clips en attente déjà pré-triés par un trieur : décision rapide */
      triaged,
      /** Suggestions de joueurs pas encore traitées */
      newSuggestions,
      unavailableLinks,
      /**
       * Par jeu : clips acceptés disponibles, modes dont les salons gratuits par défaut peuvent se jouer sur ce jeu (assez
       * de clips pour une partie aux réglages par défaut), salles d'attente par défaut ouvertes sur ce jeu
       */
      games: games.map(({ approved_clips, system_lobbies, ...g }) => {
        const approvedClips = Number(approved_clips);
        return {
          ...g,
          guesses: Number(g.guesses),
          approvedClips,
          playableModes: ROOM_MODES.filter((m) => approvedClips >= roomClipsNeeded({ rounds: ROOM_DEFAULT_ROUNDS, ...modeSettings(m) })),
          systemLobbies: Number(system_lobbies),
        };
      }),
    };
  }

  async uploadUrl(b: { contentType: UploadContentType; sizeBytes: number }) {
    try {
      return await this.storage.createUploadUrl(b.contentType, b.sizeBytes);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
  }

  async createClip(actorId: string, b: z.infer<typeof CreateClipBody>) {
    const rank = await this.prisma.rank.findUnique({ where: { id: b.rankId }, include: { game: { select: { isActive: true } } } });
    if (!rank || rank.gameId !== b.gameId || !rank.game.isActive) throw new BadRequestException("Le rang n'appartient pas à ce jeu");
    if (!(await this.storage.exists(b.storageKey))) throw new BadRequestException("La vidéo n'a pas été reçue. Réessaie l'envoi.");
    if (b.posterKey && !KEY_PATTERN.test(b.posterKey)) throw new BadRequestException("Image d'aperçu invalide.");
    // Un clip ajouté par la modération est publié directement
    const clip = await this.prisma.clip.create({
      data: { ...b, uploaderId: actorId, source: "ADMIN", status: "APPROVED", reviewerId: actorId, reviewedAt: new Date() },
    });
    await this.audit.log(actorId, "clip.create", "clip", clip.id);
    void this.processing.enqueue(clip.id);
    return clip;
  }

  /**
   * Liste des clips. `status` : un statut de modération, ALL, ou une vue liée aux défis du jour :
   * TODAY (défis du jour en cours), SCHEDULED (planifiés pour les jours suivants),
   * AVAILABLE (acceptés et jamais passés en défi : candidats pour les prochains tirages).
   */
  /** Clip publié directement à partir d'un lien YouTube ou Medal public */
  async createLinkClip(actorId: string, b: z.infer<typeof CreateLinkClipBody>) {
    const link = parseClipLink(b.link);
    if (!link) throw new BadRequestException("Seuls les liens YouTube, Medal et TikTok sont acceptés.");
    return this.linkClips.create(actorId, {
      gameId: b.gameId, rankId: b.rankId, provider: link.provider, videoId: link.videoId, startSec: b.startSec ?? link.startSec ?? 0,
      durationSec: b.durationSec, difficulty: b.difficulty, inGamePseudo: b.inGamePseudo, proofUrl: b.proofUrl,
      // TikTok : le compte se lit dans l'adresse (@pseudo), le site ne donne ni titre ni auteur
      creditName: b.creditName ?? (link.author ? `@${link.author}` : undefined),
      creditUrl: b.creditUrl ?? (link.author ? tiktokProfileUrl(link.author) : undefined),
    });
  }

  /** Vérifie maintenant toutes les vidéos des clips à lien (ou d'un seul fournisseur) */
  async checkLinks(actorId: string, provider?: ClipLinkProvider) {
    let report;
    try {
      report = await this.linkCheck.checkAll(true, provider);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    await this.audit.log(actorId, "clips.check_links", "clip", provider ?? "all", { ...report });
    return report;
  }

  /**
   * Supprime d'un coup les clips dont la vidéo n'est plus en ligne (même règle que la suppression d'un clip : un défi du
   * jour est remplacé, les points déjà gagnés restent)
   */
  async deleteUnavailable(actorId: string, provider?: ClipLinkProvider) {
    const rows = await this.prisma.clip.findMany({
      where: { deletedAt: null, ...KIND_WHERE.UNAVAILABLE, ...(provider ? { linkProvider: provider } : {}) },
      select: { id: true },
      take: 500,
    });
    let deleted = 0;
    for (const r of rows) {
      if ((await this.removal.remove(r.id)) !== "missing") deleted++;
    }
    await this.audit.log(actorId, "clips.delete_unavailable", "clip", provider ?? "all", { deleted });
    return { deleted };
  }

  async listClips(status: string, page: number, game?: string, kind?: ClipKind) {
    const today = todayUtc();
    const view: Record<string, Prisma.ClipWhereInput> = {
      ALL: {},
      TODAY: { dailies: { some: { date: today } } },
      SCHEDULED: { dailies: { some: { date: { gt: today } } } },
      AVAILABLE: { status: "APPROVED", dailies: { none: {} } },
      // En attente : avec ou sans avis d'un trieur
      TRIAGED: { status: "PENDING_REVIEW", triageDecision: { not: null } },
      UNTRIAGED: { status: "PENDING_REVIEW", triageDecision: null },
    };
    const base: Prisma.ClipWhereInput = {
      deletedAt: null,
      game: { isActive: true, ...(game ? { slug: game } : {}) },
      ...(view[status] ?? { status: status as ClipStatus }),
    };
    const where: Prisma.ClipWhereInput = kind ? { AND: [base, KIND_WHERE[kind]] } : base;
    // Nombre de clips de la liste par source (filtre « Source »)
    const kinds = Object.fromEntries(
      await Promise.all((Object.keys(KIND_WHERE) as ClipKind[]).map(async (k) => [k, await this.prisma.clip.count({ where: { AND: [base, KIND_WHERE[k]] } })] as const)),
    ) as Record<ClipKind, number>;
    const [rows, total] = await Promise.all([
      this.prisma.clip.findMany({
        where,
        include: {
          game: { select: { slug: true, name: true } },
          rank: { select: { name: true } },
          uploader: { select: { displayName: true, username: true } },
          triagedBy: { select: { displayName: true } },
          dailies: { select: { date: true }, orderBy: { date: "desc" }, take: 5 },
        },
        orderBy: { createdAt: ["PENDING_REVIEW", "TRIAGED", "UNTRIAGED"].includes(status) ? "asc" : "desc" },
        ...paginate(page),
      }),
      this.prisma.clip.count({ where }),
    ]);
    // Réponses au clip actuel du défi du jour (un défi dont le clip a été remplacé garde les réponses à l'ancien clip)
    const todayAnswers = await this.prisma.guess.groupBy({
      by: ["clipId"],
      where: { clipId: { in: rows.map((c) => c.id) }, dailyChallenge: { date: today } },
      _count: true,
    });
    const answersOf = (clipId: string) => todayAnswers.find((a) => a.clipId === clipId)?._count ?? 0;
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const items = rows.map(({ dailies, ...c }) => ({
      ...c,
      daily: {
        today: dailies.some((d) => d.date.getTime() === today.getTime()),
        todayPlayers: answersOf(c.id),
        upcoming: dailies.filter((d) => d.date > today).map((d) => day(d.date)).sort(),
        past: dailies.filter((d) => d.date < today).map((d) => day(d.date)),
      },
    }));
    return { items, total, page, pageSize: PAGE, kinds };
  }

  // ---------- Stockage ----------

  storageOverview() {
    return this.processing.overview();
  }

  async storageCleanup(actorId: string) {
    const report = await this.processing.cleanup();
    await this.audit.log(actorId, "storage.cleanup", "storage", "all", { ...report });
    return report;
  }

  async clipDetail(id: string) {
    const clip = await this.prisma.clip.findUnique({
      where: { id },
      include: {
        game: { include: { ranks: { orderBy: { order: "asc" } } } },
        rank: true,
        reports: true,
        uploader: { select: { displayName: true, username: true } },
        triagedBy: { select: { displayName: true } },
      },
    });
    if (!clip || clip.deletedAt) throw new NotFoundException();
    // Clip à lien : lecteur intégré YouTube / Medal et page d'origine (titre, chaîne et description à vérifier)
    const video = clip.fileDeletedAt && !clip.linkProvider ? { videoUrl: null, videoKind: "FILE" as const } : await clipVideo(this.storage, { ...clip, hlsKey: null, posterKey: null });
    return { ...clip, previewUrl: video.videoUrl, videoKind: video.videoKind, linkUrl: clipLinkUrl(clip) };
  }

  async reviewClip(actorId: string, id: string, b: z.infer<typeof ReviewClipBody>) {
    const existing = await this.prisma.clip.findUnique({ where: { id }, select: { deletedAt: true } });
    if (!existing || existing.deletedAt) throw new NotFoundException();
    const data: Prisma.ClipUpdateInput =
      b.decision === "APPROVE"
        ? { status: "APPROVED", ...(b.rankId ? { rank: { connect: { id: b.rankId } } } : {}), ...(b.difficulty ? { difficulty: b.difficulty } : {}) }
        : { status: "REJECTED", rejectionReason: b.reason.trim() };
    const clip = await this.prisma.clip.update({
      where: { id },
      data: { ...data, reviewer: { connect: { id: actorId } }, reviewedAt: new Date() },
    });
    // Clip refusé : l'accord de promotion prend fin (plus d'utilisation, vidéos publiées à retirer)
    if (b.decision === "REJECT") await this.promo.endConsent(id, null, "clip refusé par la modération");
    await this.audit.log(
      actorId,
      `clip.${b.decision.toLowerCase()}`,
      "clip",
      id,
      { ...b, ...(clip.triageDecision ? { triage: clip.triageDecision, triageAgreed: clip.triageDecision === b.decision } : {}) },
      { targetUserId: clip.source === "COMMUNITY" ? clip.uploaderId : null },
    );
    if (clip.source === "COMMUNITY") {
      // Succès « clips acceptés » pour l'auteur, et notification de la décision sur son téléphone
      if (b.decision === "APPROVE") await this.achievements.evaluate(clip.uploaderId);
      await this.push.toUsers([clip.uploaderId], {
        title: b.decision === "APPROVE" ? "Ton clip est accepté !" : "Ton clip n'a pas été retenu",
        body: b.decision === "APPROVE" ? "Il rejoint les clips du jeu : les joueurs vont bientôt deviner ton rang." : `Motif : ${b.reason}`,
        data: { url: "my-clips" },
      });
    }
    return clip;
  }

  /**
   * Confirme d'un coup les avis des trieurs (clips pré-triés encore en attente) : même effet qu'une décision
   * clip par clip (journal, notification, succès). Un clip déjà traité entre-temps est ignoré.
   */
  async confirmTriage(actorId: string, ids: string[]) {
    const clips = await this.prisma.clip.findMany({
      where: { id: { in: ids }, status: "PENDING_REVIEW", deletedAt: null, triageDecision: { not: null } },
      select: { id: true, triageDecision: true, triageNote: true },
    });
    let approved = 0;
    let rejected = 0;
    for (const c of clips) {
      if (c.triageDecision === "APPROVE") {
        await this.reviewClip(actorId, c.id, { decision: "APPROVE" });
        approved++;
      } else {
        await this.reviewClip(actorId, c.id, { decision: "REJECT", reason: c.triageNote?.trim() || "Clip non retenu après vérification." });
        rejected++;
      }
    }
    return { approved, rejected, skipped: ids.length - clips.length };
  }

  /**
   * Planifie un clip sur un des défis d'une journée : au numéro demandé (remplace le clip prévu), sinon à la première
   * place libre. Un même clip ne peut pas servir deux fois le même jour.
   */
  async scheduleDaily(actorId: string, b: z.infer<typeof ScheduleDailyBody>) {
    const date = new Date(`${b.date}T00:00:00Z`);
    if (date.getTime() <= Date.now() - 86_400_000) throw new BadRequestException("Impossible de modifier un jour passé");
    const clip = await this.prisma.clip.findUnique({ where: { id: b.clipId }, include: { game: { select: { isActive: true } } } });
    if (clip?.status !== "APPROVED" || clip.deletedAt || !clip.game.isActive) throw new BadRequestException("Le clip doit être accepté");
    const sameDay = await this.prisma.dailyChallenge.findMany({
      where: { date, gameId: clip.gameId },
      include: { _count: { select: { guesses: true } } },
      orderBy: { slot: "asc" },
    });
    const already = sameDay.find((d) => d.clipId === clip.id);
    if (already && already.slot !== b.slot) throw new BadRequestException(`Ce clip est déjà le défi n° ${already.slot} de ce jour.`);

    let slot = b.slot;
    if (!slot) {
      slot = Array.from({ length: DAILY_PER_GAME }, (_, i) => i + 1).find((n) => !sameDay.some((d) => d.slot === n));
      if (!slot) {
        throw new BadRequestException(`Les ${DAILY_PER_GAME} défis de ce jour sont déjà prévus pour ce jeu : choisis le numéro du défi à remplacer.`);
      }
    }
    const existing = sameDay.find((d) => d.slot === slot);
    if (existing && existing._count.guesses > 0 && existing.clipId !== clip.id) {
      throw new BadRequestException("Des joueurs ont déjà répondu à ce défi : il ne peut plus être changé.");
    }
    const daily = await this.prisma.dailyChallenge.upsert({
      where: { date_gameId_slot: { date, gameId: clip.gameId, slot } },
      create: { date, gameId: clip.gameId, slot, clipId: clip.id },
      update: { clipId: clip.id },
    });
    await this.audit.log(actorId, "daily.schedule", "daily", daily.id, { ...b, slot });
    return daily;
  }

  /** Retire un clip du planning (le clip reste disponible) ; un tirage au sort le remplacera ce jour-là. */
  async unscheduleDaily(actorId: string, id: string) {
    const daily = await this.prisma.dailyChallenge.findUnique({ where: { id }, include: { _count: { select: { guesses: true } } } });
    if (!daily) throw new NotFoundException("Défi introuvable.");
    if (daily.date < todayUtc()) throw new BadRequestException("Impossible de modifier un jour passé.");
    if (daily._count.guesses > 0) {
      throw new BadRequestException("Des joueurs ont déjà répondu à ce défi. Pour le changer quand même, supprime le clip : il sera remplacé.");
    }
    await this.prisma.dailyChallenge.delete({ where: { id } });
    await this.audit.log(actorId, "daily.unschedule", "daily", id, { clipId: daily.clipId, date: daily.date.toISOString().slice(0, 10) });
  }

  /** Suppression d'un clip (voir ClipRemovalService), journalisée. */
  async deleteClip(actorId: string, id: string) {
    const result = await this.removal.remove(id);
    if (result === "missing") throw new NotFoundException();
    await this.audit.log(actorId, "clip.delete", "clip", id, { result });
    // S'il était défi du jour, le remplaçant est tiré au sort tout de suite
    await this.clips.ensureTodayDailies();
  }

  /**
   * Annule l'acceptation d'un clip (accepté par erreur) : il repart en file d'attente et n'est plus proposé aux joueurs.
   * Les défis du jour à venir qui l'utilisaient sont libérés.
   */
  async unpublishClip(actorId: string, id: string) {
    const clip = await this.prisma.clip.findUnique({ where: { id }, select: { status: true, deletedAt: true } });
    if (!clip || clip.deletedAt) throw new NotFoundException();
    if (clip.status !== "APPROVED") throw new BadRequestException("Seul un clip accepté peut être retiré de la publication.");
    await this.prisma.dailyChallenge.deleteMany({ where: { clipId: id, guesses: { none: {} } } });
    const updated = await this.prisma.clip.update({ where: { id }, data: { status: "PENDING_REVIEW", reviewedAt: null } });
    await this.promo.endConsent(id, null, "clip retiré de la publication");
    await this.audit.log(actorId, "clip.unpublish", "clip", id);
    return updated;
  }

  dailyCalendar() {
    return this.prisma.dailyChallenge.findMany({
      where: { date: { gte: new Date(Date.now() - 7 * 86_400_000) }, game: { isActive: true } },
      include: {
        game: { select: { slug: true, name: true, sortOrder: true } },
        clip: { select: { id: true, inGamePseudo: true, rank: { select: { name: true } } } },
        _count: { select: { guesses: true } },
      },
      orderBy: [{ date: "asc" }, { game: { sortOrder: "asc" } }, { slot: "asc" }],
    });
  }

  async listUsers(q: string, page: number) {
    const where: Prisma.UserWhereInput = {
      status: { not: "DELETED" },
      ...(q ? { OR: [{ username: { contains: pseudoKey(q) } }, { displayName: { contains: q, mode: "insensitive" } }, { email: { contains: q.toLowerCase() } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          id: true, username: true, displayName: true, email: true, role: true, status: true, xp: true, level: true, createdAt: true, avatarUrl: true,
          emailVerifiedAt: true, chatMutedUntil: true, totpEnabledAt: true,
          subscription: { select: { status: true, currentPeriodEnd: true } },
        },
        orderBy: { createdAt: "desc" },
        ...paginate(page),
      }),
      this.prisma.user.count({ where }),
    ]);
    const now = new Date();
    const items = rows.map(({ subscription, emailVerifiedAt, chatMutedUntil, totpEnabledAt, ...u }) => ({
      ...u,
      vip: vipStatus(subscription),
      emailVerified: !!emailVerifiedAt,
      chatMutedUntil: chatMutedUntil && chatMutedUntil > now ? chatMutedUntil.toISOString() : null,
      mfaEnabled: !!totpEnabledAt,
    }));
    // Fondateur présent : lui seul peut agir sur les comptes administrateurs
    const ownerExists = (await this.prisma.user.count({ where: { role: "OWNER" } })) > 0;
    return { items, total, page, pageSize: PAGE, ownerExists };
  }

  async updateUser(actorId: string, id: string, b: z.infer<typeof UpdateUserBody>) {
    if (id === actorId) throw new BadRequestException("Impossible de modifier son propre compte");
    await assertCanManage(this.prisma, actorId, id);
    if (b.role) await assertCanSetRole(this.prisma, actorId, b.role);
    const { reason, ...data } = b;
    const previous = await this.prisma.user.findUniqueOrThrow({ where: { id }, select: { role: true, status: true } });
    const user = await this.prisma.user.update({ where: { id }, data, select: { id: true, role: true, status: true } });
    if (b.status && b.status !== "ACTIVE") await this.tokens.revokeAll(id);
    // Avant / après : seulement les champs modifiés
    const keys = (Object.keys(data) as ("role" | "status")[]).filter((k) => previous[k] !== user[k]);
    await this.audit.log(actorId, "user.update", "user", id, data, {
      before: Object.fromEntries(keys.map((k) => [k, previous[k]])),
      after: Object.fromEntries(keys.map((k) => [k, user[k]])),
      reason,
    });
    return user;
  }

  /**
   * Remise à zéro des statistiques d'un joueur (faille exploitée, triche) : XP, niveau, séries, record Infini,
   * statistiques par jeu, succès, places dans les classements (en cours et saisons archivées) et bilan des duels.
   * Les réponses déjà données restent en base mais ne comptent plus (statsResetAt) : les défis du jour
   * déjà joués ne peuvent donc pas être rejoués.
   */
  async resetStats(actorId: string, id: string, reason?: string) {
    await assertCanManage(this.prisma, actorId, id);
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: {
        status: true, displayName: true, xp: true, level: true, totalGuesses: true, exactGuesses: true, dailyStreak: true, bestDailyStreak: true,
        winStreak: true, bestWinStreak: true, infiniteBest: true, statsResetAt: true,
      },
    });
    if (!target || target.status === "DELETED") throw new NotFoundException("Compte introuvable.");
    const now = new Date();
    const [, , achievements, snapshots] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: {
          xp: 0, level: 1, dailyStreak: 0, bestDailyStreak: 0, lastDailyDate: null, infiniteBest: 0,
          winStreak: 0, bestWinStreak: 0, totalGuesses: 0, exactGuesses: 0, statsResetAt: now,
        },
      }),
      this.prisma.userGameStats.deleteMany({ where: { userId: id } }),
      this.prisma.userAchievement.deleteMany({ where: { userId: id } }),
      this.prisma.leaderboardSnapshot.deleteMany({ where: { userId: id } }),
      this.prisma.infiniteRun.updateMany({ where: { userId: id, endedAt: null }, data: { endedAt: now } }),
    ]);
    const leaderboards = await this.leaderboards.removeUser(id);
    // Titres, badges et cadres gagnés en jouant retirés (ceux attribués par l'équipe restent)
    const rewards = await this.cosmetics.revokeEarned(id);
    const { status: _status, displayName, statsResetAt, ...before } = target;
    await this.audit.log(
      actorId,
      "user.reset_stats",
      "user",
      id,
      { rewards, displayName, achievements: achievements.count, archivedRankings: snapshots.count, leaderboards },
      {
        before: { ...before, statsResetAt: statsResetAt?.toISOString() ?? null },
        after: {
          xp: 0, level: 1, totalGuesses: 0, exactGuesses: 0, dailyStreak: 0, bestDailyStreak: 0, winStreak: 0, bestWinStreak: 0, infiniteBest: 0,
          statsResetAt: now.toISOString(),
        },
        reason,
      },
    );
    return { achievements: achievements.count, leaderboards, archivedRankings: snapshots.count, rewards };
  }

  /** Confirmation de l'adresse email par un administrateur (email jamais reçu), journalisée. */
  /** Le compte existe et l'auteur a autorité sur lui (rôle supérieur) */
  async assertManageable(actorId: string, id: string) {
    await assertCanManage(this.prisma, actorId, id);
    const target = await this.prisma.user.findUnique({ where: { id }, select: { status: true } });
    if (!target || target.status === "DELETED") throw new NotFoundException("Compte introuvable.");
  }

  async logAction(actorId: string, action: string, userId: string) {
    await this.audit.log(actorId, action, "user", userId, {}, { targetUserId: userId });
  }

  async verifyEmail(actorId: string, id: string) {
    await assertCanManage(this.prisma, actorId, id);
    const target = await this.prisma.user.findUnique({ where: { id }, select: { status: true, email: true, emailVerifiedAt: true } });
    if (!target || target.status === "DELETED") throw new NotFoundException("Compte introuvable.");
    if (!target.email) throw new BadRequestException("Ce compte n'a pas d'adresse email.");
    if (target.emailVerifiedAt) throw new BadRequestException("L'adresse email est déjà confirmée.");
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { emailVerifiedAt: now } }),
      // Les liens de confirmation encore valides ne servent plus
      this.prisma.emailVerificationToken.updateMany({ where: { userId: id, usedAt: null }, data: { usedAt: now } }),
    ]);
    await this.audit.log(actorId, "user.verify_email", "user", id, { email: target.email });
  }

  /** Suppression d'un compte par un administrateur (même effet que la suppression par le joueur), journalisée. */
  async deleteUser(actorId: string, id: string) {
    if (id === actorId) throw new BadRequestException("Supprime ton propre compte depuis ton profil sur le site.");
    const target = await this.prisma.user.findUnique({ where: { id }, select: { role: true, status: true, displayName: true } });
    if (!target || target.status === "DELETED") throw new NotFoundException("Compte introuvable.");
    await assertCanManage(this.prisma, actorId, id);
    if (target.role === "ADMIN" || target.role === "OWNER") throw new BadRequestException("Retire d'abord le rôle administrateur de ce compte.");
    await this.users.deleteAccount(id);
    await this.audit.log(actorId, "user.delete", "user", id, { displayName: target.displayName });
  }

  async listReports(status: string, page: number) {
    const where = { status: status as ReportStatus };
    const [items, total] = await Promise.all([
      this.prisma.report.findMany({
        where,
        include: { clip: { select: { id: true, reportCount: true, game: { select: { slug: true } } } }, reporter: { select: { displayName: true } } },
        orderBy: { createdAt: "asc" },
        ...paginate(page),
      }),
      this.prisma.report.count({ where }),
    ]);
    return { items, total, page, pageSize: PAGE };
  }

  async resolveReport(actorId: string, id: string, b: z.infer<typeof ResolveReportBody>) {
    const report = await this.prisma.report.update({
      where: { id },
      data: { status: b.status, resolution: b.resolution, resolverId: actorId, resolvedAt: new Date() },
    });
    if (b.archiveClip) {
      await this.prisma.clip.update({
        where: { id: report.clipId },
        data: { status: "ARCHIVED", rejectionReason: "Retiré après un signalement de joueur.", reviewedAt: new Date() },
      });
    }
    await this.audit.log(actorId, "report.resolve", "report", id, b);
    return report;
  }

  async upsertAchievement(actorId: string, id: string | undefined, b: z.infer<typeof AchievementBody>) {
    const data = { ...b, criteria: b.criteria as Prisma.InputJsonValue };
    const a = id
      ? await this.prisma.achievement.update({ where: { id }, data })
      : await this.prisma.achievement.create({ data });
    await this.audit.log(actorId, id ? "achievement.update" : "achievement.create", "achievement", a.id);
    return a;
  }

  auditTrail(page: number) {
    return this.prisma.auditLog.findMany({
      include: { actor: { select: { displayName: true } } },
      orderBy: { createdAt: "desc" },
      ...paginate(page),
    });
  }
}
