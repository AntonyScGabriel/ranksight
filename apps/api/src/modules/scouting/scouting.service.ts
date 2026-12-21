import { randomBytes } from "node:crypto";
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import type { Redis } from "ioredis";
import {
  GAME_SLUGS, SCOUT_GAME_SOURCES, SCOUT_STATUSES, isEpisode, keepFound, parseClipLink, rankHint, youtubeVerdict, redditComposeUrl, scoutMessage, scoutScore, tooKnown,
  type GameSlug, type ScoutCandidateDto, type ScoutExcludeReason, type ScoutExcludedAuthorDto, type ScoutFound, type ScoutImportInput, type ScoutInvitationDto,
  type ScoutMessageDto, type ScoutOverviewDto, type ScoutStatus,
} from "@ranksight/shared";
import type { Prisma, ScoutCandidate } from "../../generated/prisma/client.js";
import { AuditService } from "../../common/audit/audit.module.js";
import { env } from "../../config/env.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { REDIS } from "../../redis/redis.module.js";
import { LinkClipsService } from "../clips/link-clips.service.js";
import { ScoutSources } from "./scout-sources.js";

const DAY_MS = 86_400_000;
/* Fenêtre de recherche Twitch et durée pendant laquelle un clip trouvé peut entrer dans une sélection : SCOUTING_DAYS */
/** Clips non retenus, refusés ou écartés : supprimés après 90 jours (aucune donnée gardée sans raison) */
const RETENTION_DAYS = 90;
/** Statuts modifiables à la main ; SUBMITTED ne vient que de l'envoi de l'auteur */
const OPEN: ScoutStatus[] = ["NEW", "CONTACTED"];

type CandidateWithGame = ScoutCandidate & { game: { slug: string; name: string } };

/** Jour civil à Paris (la sélection est datée du jour où l'administration la voit) */
export const parisDay = (d = new Date()) => new Date(`${d.toLocaleDateString("en-CA", { timeZone: "Europe/Paris" })}T00:00:00Z`);

@Injectable()
export class ScoutingService {
  private readonly logger = new Logger(ScoutingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sources: ScoutSources,
    private readonly audit: AuditService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly linkClips: LinkClipsService,
  ) {}

  async overview(): Promise<ScoutOverviewDto> {
    const [last, grouped] = await Promise.all([
      this.prisma.scoutRun.findFirst({ orderBy: { startedAt: "desc" } }),
      this.prisma.scoutCandidate.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);
    const counts = Object.fromEntries(SCOUT_STATUSES.map((s) => [s, 0])) as Record<ScoutStatus, number>;
    for (const g of grouped) counts[g.status] = g._count._all;
    // Les clips trouvés mais jamais retenus ne sont pas « à contacter »
    counts.NEW = await this.prisma.scoutCandidate.count({ where: { status: "NEW", shortlistedOn: { not: null } } });
    return {
      sources: { twitch: this.sources.twitchReady, reddit: this.sources.redditReady, youtube: this.sources.youtubeReady },
      dailyEnabled: env().SCOUTING_DAILY,
      perGame: env().SCOUTING_PER_GAME,
      days: env().SCOUTING_DAYS,
      maxClips: env().SCOUTING_MAX_CLIPS,
      lastRun: last && {
        startedAt: last.startedAt.toISOString(), finishedAt: last.finishedAt?.toISOString() ?? null,
        found: last.found, added: last.added, shortlisted: last.shortlisted, errors: last.errors, manual: last.manual,
      },
      counts,
    };
  }

  async list(status: ScoutStatus, game?: string): Promise<ScoutCandidateDto[]> {
    const where: Prisma.ScoutCandidateWhereInput = {
      status,
      ...(status === "NEW" ? { shortlistedOn: { not: null } } : {}),
      ...(game ? { game: { slug: game } } : {}),
    };
    const rows = await this.prisma.scoutCandidate.findMany({
      where,
      include: { game: { select: { slug: true, name: true } } },
      orderBy: status === "NEW" ? [{ shortlistedOn: "desc" }, { score: "desc" }] : [{ updatedAt: "desc" }],
      take: 100,
    });
    return rows.map((r) => this.toDto(r));
  }

  @Cron("0 8 * * *", { timeZone: "Europe/Paris" })
  async daily() {
    if (!env().SCOUTING_DAILY || !this.anySource) return;
    await this.search(false).catch((e: Error) => this.logger.warn(`Recherche quotidienne : ${e.message}`));
  }

  private get anySource() {
    return this.sources.twitchReady || this.sources.redditReady || this.sources.youtubeReady;
  }

  /** Recherche sur les sources configurées, enregistrement des nouveaux clips, puis sélection du jour par jeu */
  async search(manual: boolean, actorId: string | null = null) {
    if (!this.anySource) {
      throw new BadRequestException("Aucune source configurée : ajoute la clé YouTube ou les clés Twitch ou Reddit dans la configuration de l'API.");
    }
    if (!(await this.redis.set("scouting:lock", "1", "EX", 900, "NX"))) throw new ConflictException("Une recherche est déjà en cours.");
    const run = await this.prisma.scoutRun.create({ data: { manual } });
    const errors: string[] = [];
    let found = 0;
    let added = 0;
    try {
      const filters = { minViews: env().SCOUTING_MIN_VIEWS, languages: env().SCOUTING_LANGUAGES };
      const slugs = env().SCOUTING_GAMES.filter((s): s is GameSlug => (GAME_SLUGS as readonly string[]).includes(s));
      const games = await this.prisma.game.findMany({ where: { slug: { in: slugs }, isActive: true }, include: { ranks: { select: { tier: true, name: true } } } });
      const now = new Date();
      const excluded = new Set((await this.prisma.scoutExcludedAuthor.findMany({ select: { source: true, authorKey: true } })).map((a) => `${a.source}:${a.authorKey}`));
      const known = { excludePartners: env().SCOUTING_EXCLUDE_PARTNERS, maxFollowers: env().SCOUTING_MAX_FOLLOWERS };
      const followers = new Map<string, number>();
      let followersAvailable = true;
      for (const game of games) {
        const where = SCOUT_GAME_SOURCES[game.slug as GameSlug];
        const batch: ScoutFound[] = [];
        if (this.sources.twitchReady) {
          await this.sources.twitchClips(where.twitchGameId, new Date(now.getTime() - env().SCOUTING_DAYS * DAY_MS), now)
            .then((f) => batch.push(...f), (e: Error) => errors.push(`${game.name} · ${e.message}`));
        }
        if (this.sources.redditReady) {
          for (const sub of where.subreddits) {
            await this.sources.redditTop(sub).then((f) => batch.push(...f), (e: Error) => errors.push(`${game.name} · ${e.message}`));
          }
        }
        if (this.sources.youtubeReady) {
          await this.sources.youtubeVideos(where.youtubeQueries, new Date(now.getTime() - env().SCOUTING_DAYS * DAY_MS), "short", now)
            .then((f) => batch.push(...f), (e: Error) => errors.push(`${game.name} · ${e.message}`));
          await this.sources.youtubeVideos(where.youtubeEpisodeQueries, new Date(now.getTime() - env().SCOUTING_YOUTUBE_EPISODE_DAYS * DAY_MS), "any", now)
            .then((f) => batch.push(...f), (e: Error) => errors.push(`${game.name} · ${e.message}`));
        }
        found += batch.length;
        const tiers = [...new Set(game.ranks.flatMap((r) => [r.tier, r.name]))];
        // Twitch et Reddit : seuls les clips dont le titre donne le rang sont gardés (rang inconnu = écarté).
        // YouTube : le titre ne donne pas le rang (le lecteur intégré l'affiche) ; voir youtubeVerdict. Caméra annoncée :
        // écarté partout.
        let kept = batch
          .filter((f) => keepFound(f, filters) && !excluded.has(`${f.source}:${f.authorKey}`))
          .map((f) => (f.source === "YOUTUBE" ? { f, ...youtubeVerdict(f, tiers) } : { f, hint: rankHint(f.title, tiers), keep: true }))
          .filter((k) => k.keep && (k.f.source === "YOUTUBE" || !!k.hint));
        // Créateurs connus écartés : partenaires Twitch et chaînes au-delà du nombre d'abonnés maximum
        const twitchIds = kept.map((k) => k.f.authorId).filter((id): id is string => !!id && !followers.has(id));
        if (twitchIds.length && known.maxFollowers > 0 && followersAvailable) {
          const r = await this.sources.twitchFollowers(twitchIds).catch((e: Error) => {
            errors.push(e.message);
            return { totals: new Map<string, number>(), available: true };
          });
          for (const [id, n] of r.totals) followers.set(id, n);
          if (!r.available) {
            followersAvailable = false;
            errors.push("Twitch : nombre d'abonnés indisponible, seules les chaînes partenaires sont écartées");
          }
        }
        kept = kept.filter(({ f }) => !tooKnown(f, f.authorId ? followers.get(f.authorId) ?? null : null, known));
        const res = await this.prisma.scoutCandidate.createMany({
          skipDuplicates: true,
          data: kept.map(({ f, hint }) => ({
            source: f.source, externalId: f.externalId, url: f.url, title: f.title, authorName: f.authorName, authorUrl: f.authorUrl,
            authorKey: f.authorKey, thumbnailUrl: f.thumbnailUrl, language: f.language, durationSec: f.durationSec, views: f.views,
            publishedAt: f.publishedAt, gameId: game.id, rankHint: hint?.slice(0, 40) ?? null, score: scoutScore(f, now),
          })),
        });
        added += res.count;
      }
      const shortlisted = await this.shortlist(games.map((g) => g.id));
      const errorText = errors.length ? [...new Set(errors)].join(" · ").slice(0, 1000) : null;
      await this.prisma.scoutRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), found, added, shortlisted, errors: errorText } });
      if (actorId) await this.audit.log(actorId, "scouting.search", "scout_run", run.id, { found, added, shortlisted });
      return { found, added, shortlisted, errors: errorText };
    } catch (e) {
      await this.prisma.scoutRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), found, added, errors: (e as Error).message.slice(0, 1000) } });
      throw e;
    } finally {
      await this.redis.del("scouting:lock");
    }
  }

  /**
   * Complète la sélection du jour de chaque jeu jusqu'à SCOUTING_PER_GAME clips, les mieux classés d'abord. Les vidéos
   * YouTube (ajoutables directement) ont leur propre sélection du même nombre, pour ne pas évincer Twitch et Reddit.
   */
  private async shortlist(gameIds: string[]) {
    const day = parisDay();
    const perGame = env().SCOUTING_PER_GAME;
    let total = 0;
    for (const gameId of gameIds) for (const youtube of [false, true]) {
      const source = youtube ? { source: "YOUTUBE" as const } : { source: { not: "YOUTUBE" as const } };
      const already = await this.prisma.scoutCandidate.count({ where: { gameId, shortlistedOn: day, ...source } });
      if (already >= perGame) continue;
      const picks = await this.prisma.scoutCandidate.findMany({
        where: { gameId, status: "NEW", shortlistedOn: null, foundAt: { gte: new Date(Date.now() - env().SCOUTING_DAYS * DAY_MS) }, ...source },
        orderBy: { score: "desc" },
        take: perGame - already,
        select: { id: true },
      });
      if (!picks.length) continue;
      const r = await this.prisma.scoutCandidate.updateMany({ where: { id: { in: picks.map((p) => p.id) } }, data: { shortlistedOn: day } });
      total += r.count;
    }
    return total;
  }

  /** Demande d'accord prête à envoyer, avec le lien d'invitation (créé une seule fois et réutilisé) */
  async message(id: string, actorId: string): Promise<ScoutMessageDto> {
    let c = await this.get(id);
    if (!OPEN.includes(c.status)) throw new ConflictException("Ce clip n'attend plus de demande d'accord.");
    if (!c.inviteCode) {
      c = await this.prisma.scoutCandidate.update({
        where: { id },
        data: { inviteCode: randomBytes(24).toString("base64url") },
        include: { game: { select: { slug: true, name: true } } },
      });
      await this.audit.log(actorId, "scouting.invite_created", "scout_candidate", id, { source: c.source, author: c.authorName });
    }
    const inviteUrl = `${env().WEB_URL}/submit?invitation=${c.inviteCode}`;
    const msg = scoutMessage({ source: c.source, authorName: c.authorName, title: c.title, url: c.url, gameName: c.game.name, language: c.language, inviteUrl });
    const reddit = c.source === "REDDIT";
    return {
      ...msg,
      inviteUrl,
      contactUrl: reddit ? redditComposeUrl(c.authorName, msg.subject, msg.body) : `${c.authorUrl}/about`,
      prefilled: reddit,
    };
  }

  /** Suivi à la main : demande envoyée, refus ou absence de réponse, clip écarté, remis à contacter */
  async setStatus(id: string, status: "NEW" | "CONTACTED" | "DECLINED" | "DISMISSED", note: string | undefined, actorId: string, excludeAuthor?: ScoutExcludeReason) {
    const c = await this.get(id);
    if (c.status === "SUBMITTED") throw new ConflictException("L'auteur a déjà proposé ce clip : il se gère maintenant dans « Clips ».");
    if (c.status === "IMPORTED") throw new ConflictException("Cette vidéo a déjà été ajoutée : elle se gère maintenant dans « Clips ».");
    if (excludeAuthor) {
      if (status !== "DISMISSED") throw new BadRequestException("Un auteur s'exclut en écartant son clip.");
      await this.excludeAuthor(c, excludeAuthor, actorId);
    }
    const now = new Date();
    const updated = await this.prisma.scoutCandidate.update({
      where: { id },
      data: {
        status,
        note: note ?? c.note,
        ...(status === "CONTACTED" ? { contactedAt: c.contactedAt ?? now } : {}),
        ...(status === "DECLINED" ? { answeredAt: now } : {}),
        // Clip écarté ou refusé : le lien d'invitation ne fonctionne plus
        ...(status === "DECLINED" || status === "DISMISSED" ? { inviteCode: null } : {}),
        ...(status === "NEW" && !c.shortlistedOn ? { shortlistedOn: parisDay() } : {}),
      },
      include: { game: { select: { slug: true, name: true } } },
    });
    await this.audit.log(actorId, `scouting.${status.toLowerCase()}`, "scout_candidate", id, { from: c.status, note: note ?? null });
    return this.toDto(updated);
  }

  /**
   * Exclut l'auteur pour toujours : ses autres clips en attente de contact sont écartés et ses prochains clips ignorés.
   * Les demandes déjà envoyées restent valables (l'auteur peut encore répondre).
   */
  private async excludeAuthor(c: CandidateWithGame, reason: ScoutExcludeReason, actorId: string) {
    const authorKey = c.authorKey ?? c.authorUrl.replace(/^.*\//, "").toLowerCase().slice(0, 100);
    await this.prisma.scoutExcludedAuthor.upsert({
      where: { source_authorKey: { source: c.source, authorKey } },
      create: { source: c.source, authorKey, authorName: c.authorName, reason },
      update: { reason },
    });
    await this.prisma.scoutCandidate.updateMany({
      where: { source: c.source, authorKey, status: "NEW", id: { not: c.id } },
      data: { status: "DISMISSED", inviteCode: null, note: "Auteur exclu" },
    });
    await this.audit.log(actorId, "scouting.author_excluded", "scout_candidate", c.id, { source: c.source, author: c.authorName, reason });
  }

  async excludedAuthors(): Promise<ScoutExcludedAuthorDto[]> {
    const rows = await this.prisma.scoutExcludedAuthor.findMany({ orderBy: { createdAt: "desc" }, take: 500 });
    return rows.map((a) => ({ id: a.id, source: a.source, authorName: a.authorName, authorKey: a.authorKey, reason: a.reason, createdAt: a.createdAt.toISOString() }));
  }

  async removeExclusion(id: string, actorId: string) {
    const a = await this.prisma.scoutExcludedAuthor.findUnique({ where: { id } });
    if (!a) throw new NotFoundException("Auteur introuvable.");
    await this.prisma.scoutExcludedAuthor.delete({ where: { id } });
    await this.audit.log(actorId, "scouting.author_included", "scout_excluded_author", id, { source: a.source, author: a.authorName });
  }

  /**
   * Ajout direct d'une vidéo YouTube repérée, sans demande d'accord : vidéo publique et intégrable, lue avec le lecteur
   * intégré de YouTube (passage choisi par l'administration, rang vérifié dans la vidéo), publiée aussitôt et créditée à
   * sa chaîne. Jamais téléchargée ni reprise sur les réseaux sociaux.
   */
  async importCandidate(id: string, input: ScoutImportInput, actorId: string): Promise<ScoutCandidateDto> {
    const c = await this.get(id);
    if (c.source !== "YOUTUBE") throw new BadRequestException("Seules les vidéos YouTube s'ajoutent directement ; pour Twitch et Reddit, demande l'accord de l'auteur.");
    // Épisode « guess the rank » : un passage par clip de l'épisode, ajoutés un par un
    if (c.status === "SUBMITTED" || (c.status === "IMPORTED" && !isEpisode(c))) throw new ConflictException("Cette vidéo est déjà dans « Clips ».");
    const link = parseClipLink(c.url);
    if (!link) throw new BadRequestException("Lien YouTube illisible.");
    if (c.durationSec !== null && input.startSec + input.durationSec > c.durationSec + 1) {
      throw new BadRequestException(`Le passage dépasse la fin de la vidéo (${Math.round(c.durationSec)} s).`);
    }
    const clip = await this.linkClips.create(actorId, {
      gameId: c.gameId, rankId: input.rankId, provider: "YOUTUBE", videoId: link.videoId, startSec: input.startSec, durationSec: input.durationSec,
      difficulty: input.difficulty, inGamePseudo: input.inGamePseudo, proofUrl: c.url, creditName: c.authorName, creditUrl: c.authorUrl, title: c.title,
      episode: isEpisode(c),
    });
    const updated = await this.prisma.scoutCandidate.update({
      where: { id },
      data: { status: "IMPORTED", clipId: clip.id, inviteCode: null, answeredAt: new Date() },
      include: { game: { select: { slug: true, name: true } } },
    });
    await this.audit.log(actorId, "scouting.imported", "scout_candidate", id, { clipId: clip.id });
    return this.toDto(updated);
  }

  /** Lien d'invitation ouvert par l'auteur : de quoi lui montrer de quel clip il s'agit */
  async invitation(code: string): Promise<ScoutInvitationDto> {
    const c = await this.prisma.scoutCandidate.findUnique({ where: { inviteCode: code }, include: { game: true } });
    if (!c || !OPEN.includes(c.status) || c.clipId || !c.game.isActive) throw new NotFoundException("Cette invitation n'est plus valable.");
    return { game: { id: c.game.id, slug: c.game.slug, name: c.game.name }, title: c.title, url: c.url, source: c.source };
  }

  /** Avant l'envoi : l'invitation doit être valable et pour le jeu choisi */
  async assertInvitation(code: string, gameId: string) {
    const inv = await this.invitation(code).catch(() => {
      throw new BadRequestException("Cette invitation n'est plus valable. Tu peux quand même proposer ton clip sans elle.");
    });
    if (inv.game.id !== gameId) throw new BadRequestException(`Cette invitation concerne un clip de ${inv.game.name}.`);
  }

  /** Le clip proposé par l'auteur est relié à l'invitation (une seule fois) */
  async claim(code: string, clipId: string, userId: string) {
    const r = await this.prisma.scoutCandidate.updateMany({
      where: { inviteCode: code, clipId: null, status: { in: OPEN } },
      data: { status: "SUBMITTED", clipId, answeredAt: new Date() },
    });
    if (r.count) {
      const c = await this.prisma.scoutCandidate.findUnique({ where: { inviteCode: code }, select: { id: true } });
      if (c) await this.audit.log(userId, "scouting.submitted", "scout_candidate", c.id, { clipId });
    }
  }

  @Cron("45 4 * * *", { timeZone: "UTC" })
  async purge() {
    const before = new Date(Date.now() - RETENTION_DAYS * DAY_MS);
    await this.prisma.scoutCandidate.deleteMany({ where: { status: { in: ["NEW", "DECLINED", "DISMISSED"] }, updatedAt: { lt: before } } });
    await this.prisma.scoutRun.deleteMany({ where: { startedAt: { lt: before } } });
  }

  private async get(id: string): Promise<CandidateWithGame> {
    const c = await this.prisma.scoutCandidate.findUnique({ where: { id }, include: { game: { select: { slug: true, name: true } } } });
    if (!c) throw new NotFoundException("Clip introuvable.");
    return c;
  }

  private toDto(c: CandidateWithGame): ScoutCandidateDto {
    return {
      id: c.id,
      source: c.source,
      game: c.game,
      url: c.url,
      title: c.title,
      authorName: c.authorName,
      authorUrl: c.authorUrl,
      thumbnailUrl: c.thumbnailUrl,
      language: c.language,
      durationSec: c.durationSec,
      views: c.views,
      publishedAt: c.publishedAt.toISOString(),
      rankHint: c.rankHint,
      importable: c.source === "YOUTUBE" && c.status !== "SUBMITTED" && (c.status !== "IMPORTED" || isEpisode(c)),
      episode: isEpisode(c),
      shortlistedOn: c.shortlistedOn?.toISOString().slice(0, 10) ?? null,
      status: c.status,
      contactedAt: c.contactedAt?.toISOString() ?? null,
      answeredAt: c.answeredAt?.toISOString() ?? null,
      clipId: c.clipId,
      note: c.note,
    };
  }
}
