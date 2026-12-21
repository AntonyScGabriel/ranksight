import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Injectable, Module, NotFoundException, Param, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Redis } from "ioredis";
import { GAME_SLUGS, TryAnswerInput, scoreGuess, type TryOverviewDto, type TryResultDto } from "@ranksight/shared";
import { z } from "zod";
import { Public } from "../../common/decorators/public.decorator.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { REDIS } from "../../redis/redis.module.js";
import { playableLinkWhere } from "../clips/clip-video.js";
import { ClipsModule } from "../clips/clips.module.js";
import { ClipsService, clipInclude, todayUtc } from "../clips/clips.service.js";

/**
 * Essai sans compte : les défis du jour de la veille d'un jeu (le dernier jour passé qui en a), jouables par un visiteur.
 * Leurs réponses sont déjà connues de tous ceux qui les ont joués ; un clip repris aujourd'hui ou plus tard en défi du jour
 * n'est jamais proposé (sa réponse fuirait). Rien n'est enregistré : ni réponse, ni score, ni XP, ni classement.
 */
@Injectable()
export class TryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clips: ClipsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Clip proposable à l'essai : accepté, jouable, jamais prévu en défi du jour aujourd'hui ou plus tard */
  private clipWhere(today: Date) {
    return { status: "APPROVED" as const, deletedAt: null, ...playableLinkWhere(), dailies: { none: { date: { gte: today } } } };
  }

  async overview(slug: string): Promise<TryOverviewDto> {
    const game = await this.prisma.game.findFirst({ where: { slug, isActive: true } });
    if (!game) throw new NotFoundException("Jeu introuvable.");
    const today = todayUtc();
    const where = { gameId: game.id, date: { lt: today }, clip: this.clipWhere(today) };
    const last = await this.prisma.dailyChallenge.findFirst({ where, orderBy: { date: "desc" }, select: { date: true } });
    const dto = { game: { id: game.id, slug: game.slug as TryOverviewDto["game"]["slug"], name: game.name, iconUrl: game.iconUrl } };
    if (!last) return { ...dto, date: null, clips: [] };
    const dailies = await this.prisma.dailyChallenge.findMany({
      where: { ...where, date: last.date },
      orderBy: { slot: "asc" },
      include: { clip: { include: clipInclude } },
    });
    const clips = await Promise.all(
      dailies.map(async (d) => {
        const { playToken: _t, mode: _m, ...clip } = await this.clips.toPlayable(d.clip, "", "DAILY", d.date);
        return clip;
      }),
    );
    return { ...dto, date: last.date.toISOString().slice(0, 10), clips };
  }

  async answer(input: TryAnswerInput): Promise<TryResultDto> {
    const today = todayUtc();
    const daily = await this.prisma.dailyChallenge.findFirst({
      where: { clipId: input.clipId, date: { lt: today }, clip: this.clipWhere(today) },
      include: { clip: { include: { rank: true, game: { include: { ranks: true } } } } },
    });
    if (!daily) throw new NotFoundException("Ce clip ne fait pas partie de l'essai.");
    const guessed = daily.clip.game.ranks.find((r) => r.id === input.rankId);
    if (!guessed) throw new BadRequestException("Ce rang n'appartient pas à ce jeu.");
    const { gameId: _a, ...correctRank } = daily.clip.rank;
    const { gameId: _b, ...guessedRank } = guessed;
    return { correctRank, guessedRank, ...scoreGuess(guessed.order, daily.clip.rank.order), communityDistribution: await this.distribution(daily.clip.id) };
  }

  /** Réponses des joueurs inscrits à ce clip (pourcentages par rang), comme après une vraie réponse */
  private async distribution(clipId: string): Promise<Record<string, number>> {
    const raw = await this.redis.hgetall(`clip:dist:${clipId}`);
    const total = Object.values(raw).reduce((s, v) => s + Number(v), 0) || 1;
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Math.round((Number(v) / total) * 1000) / 10]));
  }
}

@Controller("try")
@Public()
@Throttle({ default: { ttl: 60_000, limit: 40 } })
export class TryController {
  constructor(private readonly tries: TryService) {}

  /** GET /v1/try/:game — clips de l'essai sans compte (défis de la veille) */
  @Get(":game")
  overview(@Param("game", new ZodPipe(z.enum(GAME_SLUGS))) game: string) {
    return this.tries.overview(game);
  }

  /** POST /v1/try/answer — { clipId, rankId } : rang réel et score, rien n'est enregistré */
  @Post("answer")
  @HttpCode(200)
  answer(@Body(new ZodPipe(TryAnswerInput)) b: TryAnswerInput) {
    return this.tries.answer(b);
  }
}

@Module({ imports: [ClipsModule], controllers: [TryController], providers: [TryService] })
export class TryModule {}
