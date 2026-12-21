import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, Logger, Module, NotFoundException, Param, Post } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { Throttle } from "@nestjs/throttler";
import {
  REFERRAL_CLAIM_DAYS, REFERRAL_QUALIFY_DAYS, REFERRAL_REQUIRED_ANSWERS, ReferralCode, SetReferrerInput, pseudoKey,
  type ReferralInviterDto, type ReferralSummaryDto,
} from "@ranksight/shared";
import { AuditService } from "../../common/audit/audit.module.js";
import { AllowUnverified } from "../../common/decorators/allow-unverified.decorator.js";
import { CurrentUser, type AuthUser } from "../../common/decorators/current-user.decorator.js";
import { Public } from "../../common/decorators/public.decorator.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { env } from "../../config/env.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { PushService } from "../notifications/notifications.module.js";
import { extendVip } from "../shop/vip.js";

const DAY_MS = 86_400_000;

/**
 * Parrainage : le nouveau joueur arrivé par le lien /r/<pseudo> d'un joueur est relié à lui (dans les
 * REFERRAL_CLAIM_DAYS jours suivant son inscription). Quand il a confirmé son adresse email et donné
 * REFERRAL_REQUIRED_ANSWERS réponses (dans les REFERRAL_QUALIFY_DAYS jours), il reçoit REFERRAL_FRIEND_VIP_DAYS jours de VIP
 * et son parrain REFERRAL_VIP_DAYS jours, dans la limite de REFERRAL_MAX_PER_MONTH filleuls récompensés par 30 jours
 * (au-delà, le filleul est quand même récompensé). Vérifié toutes les 10 minutes ; chaque attribution est une ligne
 * d'achat à 0 € (« VIP de parrainage », visible dans « Mes achats ») et une entrée du journal d'audit.
 */
@Injectable()
export class ReferralsService {
  private readonly logger = new Logger(ReferralsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly push: PushService,
  ) {}

  private get settings() {
    const e = env();
    return { vipDays: e.REFERRAL_VIP_DAYS, friendVipDays: e.REFERRAL_FRIEND_VIP_DAYS, monthlyLimit: e.REFERRAL_MAX_PER_MONTH };
  }

  /** Parrain d'après son code (pseudo, accents et casse ignorés), compte actif uniquement */
  private async inviter(code: string) {
    const parsed = ReferralCode.safeParse(code);
    if (!parsed.success) return null;
    return this.prisma.user.findFirst({
      where: { username: pseudoKey(parsed.data), status: "ACTIVE" },
      select: { id: true, displayName: true, avatarUrl: true, referredById: true },
    });
  }

  async inviterInfo(code: string): Promise<ReferralInviterDto> {
    const u = await this.inviter(code);
    if (!u) throw new NotFoundException("Lien de parrainage invalide.");
    return { displayName: u.displayName, avatarUrl: u.avatarUrl, friendVipDays: this.settings.friendVipDays, requiredAnswers: REFERRAL_REQUIRED_ANSWERS };
  }

  async summary(userId: string): Promise<ReferralSummaryDto> {
    const s = this.settings;
    const since = new Date(Date.now() - 30 * DAY_MS);
    const [me, invited, rewarded, recent] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true, referredBy: { select: { displayName: true } } } }),
      this.prisma.user.count({ where: { referredById: userId } }),
      this.prisma.user.count({ where: { referredById: userId, referralRewardedAt: { not: null } } }),
      this.prisma.user.count({ where: { referredById: userId, referralRewardedAt: { gte: since } } }),
    ]);
    return {
      enabled: s.vipDays > 0 || s.friendVipDays > 0,
      code: me.username,
      invited,
      rewarded,
      pending: invited - rewarded,
      vipDays: s.vipDays,
      friendVipDays: s.friendVipDays,
      monthlyLimit: s.monthlyLimit,
      rewardedLast30Days: recent,
      requiredAnswers: REFERRAL_REQUIRED_ANSWERS,
      referredBy: me.referredBy?.displayName ?? null,
    };
  }

  /** Relie le joueur à son parrain : une seule fois, dans les jours qui suivent l'inscription, jamais soi-même ni en boucle */
  async setReferrer(userId: string, code: string) {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { createdAt: true, referredById: true } });
    if (me.referredById) throw new ConflictException("Tu as déjà un parrain.");
    if (me.createdAt.getTime() < Date.now() - REFERRAL_CLAIM_DAYS * DAY_MS) {
      throw new BadRequestException(`Le parrainage se déclare dans les ${REFERRAL_CLAIM_DAYS} jours qui suivent l'inscription.`);
    }
    const inviter = await this.inviter(code);
    if (!inviter) throw new NotFoundException("Lien de parrainage invalide.");
    if (inviter.id === userId) throw new BadRequestException("Tu ne peux pas être ton propre parrain.");
    if (inviter.referredById === userId) throw new BadRequestException("Ce joueur est ton filleul.");
    const r = await this.prisma.user.updateMany({ where: { id: userId, referredById: null }, data: { referredById: inviter.id, referredAt: new Date() } });
    if (!r.count) throw new ConflictException("Tu as déjà un parrain.");
    await this.audit.log(userId, "referral.linked", "user", userId, { referrerId: inviter.id });
    return { referredBy: inviter.displayName };
  }

  @Cron("*/10 * * * *")
  async scheduled() {
    await this.rewardQualified().catch((e: Error) => this.logger.warn(`Parrainage : ${e.message}`));
  }

  /** Récompense les filleuls qui remplissent les conditions (et leur parrain, dans sa limite) */
  async rewardQualified() {
    const s = this.settings;
    if (s.vipDays <= 0 && s.friendVipDays <= 0) return { rewarded: 0 };
    const candidates = await this.prisma.user.findMany({
      where: {
        referredById: { not: null },
        referralRewardedAt: null,
        referredAt: { gte: new Date(Date.now() - REFERRAL_QUALIFY_DAYS * DAY_MS) },
        status: "ACTIVE",
        emailVerifiedAt: { not: null },
        totalGuesses: { gte: REFERRAL_REQUIRED_ANSWERS },
        referredBy: { status: "ACTIVE" },
      },
      select: { id: true, displayName: true, referredById: true },
      take: 200,
    });
    let rewarded = 0;
    for (const friend of candidates) {
      const referrerId = friend.referredById!;
      const result = await this.prisma.$transaction(async (tx) => {
        const now = new Date();
        // Une seule récompense par filleul, même si deux passages se croisent
        const claimed = await tx.user.updateMany({ where: { id: friend.id, referralRewardedAt: null }, data: { referralRewardedAt: now } });
        if (!claimed.count) return null;
        const recent = await tx.user.count({ where: { referredById: referrerId, referralRewardedAt: { gte: new Date(now.getTime() - 30 * DAY_MS) }, id: { not: friend.id } } });
        const referrerDays = s.vipDays > 0 && recent < s.monthlyLimit ? s.vipDays : 0;
        const grant = async (userId: string, days: number) => {
          await tx.purchase.create({ data: { userId, product: "referral", days, amountCents: 0, provider: "MANUAL", status: "PAID", paidAt: now } });
          return extendVip(tx, userId, days, "MANUAL", "referral");
        };
        if (s.friendVipDays > 0) await grant(friend.id, s.friendVipDays);
        if (referrerDays > 0) await grant(referrerId, referrerDays);
        return { referrerDays };
      });
      if (!result) continue;
      rewarded++;
      await this.audit.system("referral.rewarded", "user", friend.id, { referrerId, referrerDays: result.referrerDays, friendDays: s.friendVipDays });
      if (result.referrerDays > 0) {
        await this.push.toUsers([referrerId], {
          title: "Parrainage réussi !",
          body: `${friend.displayName} joue sur RankGuess : +${result.referrerDays} jours de VIP pour toi.`,
          data: { url: "shop" },
        }).catch(() => undefined);
      }
      if (s.friendVipDays > 0) {
        await this.push.toUsers([friend.id], {
          title: "Bienvenue sur RankGuess !",
          body: `Grâce à ton parrain, tu reçois ${s.friendVipDays} jours de VIP.`,
          data: { url: "shop" },
        }).catch(() => undefined);
      }
    }
    return { rewarded };
  }
}

@Controller("referrals")
export class ReferralsController {
  constructor(private readonly referrals: ReferralsService) {}

  /** GET /v1/referrals/me — lien, filleuls et récompenses */
  @Get("me")
  summary(@CurrentUser() u: AuthUser) {
    return this.referrals.summary(u.sub);
  }

  /** POST /v1/referrals/me/referrer — { code } : juste après l'inscription, même avant la confirmation de l'adresse email */
  @AllowUnverified() @Post("me/referrer") @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  setReferrer(@CurrentUser() u: AuthUser, @Body(new ZodPipe(SetReferrerInput)) b: SetReferrerInput) {
    return this.referrals.setReferrer(u.sub, b.code);
  }

  /** GET /v1/referrals/code/:code — pseudo et photo du parrain, pour la page d'invitation */
  @Public() @Get("code/:code")
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  inviter(@Param("code") code: string) {
    return this.referrals.inviterInfo(code);
  }
}

@Module({ controllers: [ReferralsController], providers: [ReferralsService], exports: [ReferralsService] })
export class ReferralsModule {}
