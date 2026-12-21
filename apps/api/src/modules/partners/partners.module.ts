import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Logger, Module, NotFoundException, Param, Post, Query, Res,
} from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import type { Redis } from "ioredis";
import { randomBytes, randomUUID } from "node:crypto";
import {
  CLIP_MAX_BYTES, PartnerAcceptInput, PartnerCode, partnerMessage, type PartnerAcceptResult, type PartnerInvitationDto, type PartnerOverviewDto,
} from "@ranksight/shared";
import { z } from "zod";
import { AuditService } from "../../common/audit/audit.module.js";
import { decrypt, encrypt } from "../../common/crypto.js";
import { CurrentUser, type AuthUser } from "../../common/decorators/current-user.decorator.js";
import { Public } from "../../common/decorators/public.decorator.js";
import { Roles } from "../../common/decorators/roles.decorator.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { env } from "../../config/env.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { REDIS } from "../../redis/redis.module.js";
import { ClipProcessingService } from "../clips/clip-processing.service.js";
import { ClipsModule } from "../clips/clips.module.js";
import { StorageService } from "../storage/storage.service.js";

const TWITCH_ID = "https://id.twitch.tv/oauth2";
const HELIX = "https://api.twitch.tv/helix";
const SENDER_KEY = "twitch_sender";
const OPEN_STATUSES = ["NEW", "CONTACTED"] as const;
const code32 = () => randomBytes(24).toString("base64url");
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Compte Twitch de l'équipe qui envoie les messages privés (jetons chiffrés en base) */
type Sender = { accessToken: string; refreshToken: string; expiresAt: number; userId: string; login: string; adminId: string };
type OAuthState = { kind: "sender"; adminId: string } | { kind: "partner"; code: string };
type Tokens = { access_token: string; refresh_token?: string; expires_in?: number };

/**
 * Streamers partenaires (voir packages/shared/src/partners.ts). Deux connexions Twitch, sur la même adresse de retour :
 * - le compte Twitch de l'équipe (droit « user:manage:whispers ») envoie un seul message privé à chaque streamer qui a
 *   plusieurs clips repérés, au plus SCOUTING_PARTNER_PER_DAY par jour (Twitch : 40 nouveaux destinataires par jour) ;
 * - le streamer qui ouvre le lien se connecte avec son compte (droit « channel:manage:clips ») : son accord permet de
 *   télécharger les clips qu'il a choisis par l'API officielle de Twitch (« Get Clips Download »). Son jeton n'est gardé que
 *   le temps de la page (30 min, chiffré) puis révoqué.
 */
@Injectable()
export class PartnersService {
  private readonly logger = new Logger(PartnersService.name);
  /** Remplaçable dans les tests (faux serveurs Twitch) */
  fetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(30_000) });
  private appToken: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly processing: ClipProcessingService,
  ) {}

  get twitchReady() {
    return !!(env().TWITCH_CLIENT_ID && env().TWITCH_CLIENT_SECRET);
  }

  private redirectUri() {
    return `${env().API_PUBLIC_URL}/v1/partners/twitch/callback`;
  }

  // ---------------------------------------------------------------- Twitch

  private async authorizeUrl(scope: string, state: OAuthState) {
    if (!this.twitchReady) throw new BadRequestException("Twitch n'est pas configuré (TWITCH_CLIENT_ID et TWITCH_CLIENT_SECRET).");
    const s = code32();
    await this.redis.set(`partners:oauth:${s}`, JSON.stringify(state), "EX", 900);
    const q = new URLSearchParams({ client_id: env().TWITCH_CLIENT_ID, redirect_uri: this.redirectUri(), response_type: "code", scope, state: s, force_verify: "true" });
    return `${TWITCH_ID}/authorize?${q}`;
  }

  private async token(params: Record<string, string>): Promise<Tokens> {
    const res = await this.fetch(`${TWITCH_ID}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: env().TWITCH_CLIENT_ID, client_secret: env().TWITCH_CLIENT_SECRET, ...params }),
    });
    if (!res.ok) throw new BadRequestException(`Twitch a refusé la connexion (${res.status}).`);
    return (await res.json()) as Tokens;
  }

  private async revoke(token: string) {
    await this.fetch(`${TWITCH_ID}/revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: env().TWITCH_CLIENT_ID, token }),
    }).catch(() => undefined);
  }

  private async app(): Promise<string> {
    if (this.appToken && this.appToken.expiresAt > Date.now() + 60_000) return this.appToken.value;
    const t = await this.token({ grant_type: "client_credentials" });
    this.appToken = { value: t.access_token, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000 };
    return t.access_token;
  }

  private async helix(path: string, token: string, init: RequestInit = {}) {
    return this.fetch(`${HELIX}${path}`, {
      ...init,
      headers: { "Client-Id": env().TWITCH_CLIENT_ID, Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
    });
  }

  private async me(token: string): Promise<{ id: string; login: string; display_name: string }> {
    const res = await this.helix("/users", token);
    if (!res.ok) throw new BadRequestException("Compte Twitch introuvable.");
    const u = ((await res.json()) as { data?: { id: string; login: string; display_name: string }[] }).data?.[0];
    if (!u) throw new BadRequestException("Compte Twitch introuvable.");
    return u;
  }

  // ------------------------------------------------- Compte Twitch d'envoi

  private async readSender(): Promise<Sender | null> {
    const row = await this.prisma.appSecret.findUnique({ where: { key: SENDER_KEY } });
    if (!row) return null;
    try {
      return JSON.parse(decrypt(row.value)) as Sender;
    } catch {
      return null;
    }
  }

  private async saveSender(s: Sender) {
    const value = encrypt(JSON.stringify(s));
    await this.prisma.appSecret.upsert({ where: { key: SENDER_KEY }, create: { key: SENDER_KEY, value }, update: { value } });
  }

  /** Jeton du compte d'envoi, renouvelé s'il expire bientôt ; null si aucun compte n'est connecté */
  private async sender(): Promise<Sender | null> {
    const s = await this.readSender();
    if (!s) return null;
    if (s.expiresAt > Date.now() + 120_000) return s;
    const t = await this.token({ grant_type: "refresh_token", refresh_token: s.refreshToken });
    const next = { ...s, accessToken: t.access_token, refreshToken: t.refresh_token ?? s.refreshToken, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000 };
    await this.saveSender(next);
    return next;
  }

  async connectSender(adminId: string) {
    return { url: await this.authorizeUrl("user:manage:whispers", { kind: "sender", adminId }) };
  }

  async disconnectSender(adminId: string) {
    const s = await this.readSender();
    if (s) await this.revoke(s.accessToken);
    await this.prisma.appSecret.deleteMany({ where: { key: SENDER_KEY } });
    await this.audit.log(adminId, "partners.sender_disconnected", "app_secret", SENDER_KEY);
  }

  // ------------------------------------------------- Retour de Twitch (les deux connexions)

  /** Adresse où renvoyer le navigateur après la connexion Twitch */
  async callback(code: string | undefined, stateKey: string | undefined, error: string | undefined): Promise<string> {
    const raw = stateKey ? await this.redis.getdel(`partners:oauth:${stateKey}`) : null;
    if (!raw) return `${env().WEB_URL}/`;
    const state = JSON.parse(raw) as OAuthState;
    const admin = `${env().ADMIN_URL}/scouting`;
    if (state.kind === "sender") {
      if (error || !code) return `${admin}?twitch=refus`;
      try {
        const t = await this.token({ grant_type: "authorization_code", code, redirect_uri: this.redirectUri() });
        const u = await this.me(t.access_token);
        await this.saveSender({
          accessToken: t.access_token, refreshToken: t.refresh_token ?? "", expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000,
          userId: u.id, login: u.login, adminId: state.adminId,
        });
        await this.audit.log(state.adminId, "partners.sender_connected", "app_secret", SENDER_KEY, { login: u.login });
        return `${admin}?twitch=ok`;
      } catch {
        return `${admin}?twitch=erreur`;
      }
    }
    const invite = await this.prisma.scoutPartnerInvite.findUnique({ where: { inviteCode: state.code } });
    if (!invite) return `${env().WEB_URL}/`;
    const page = `${this.webBase(invite.language)}/partenaire/${invite.inviteCode}`;
    if (error || !code) return `${page}?erreur=refus`;
    try {
      const t = await this.token({ grant_type: "authorization_code", code, redirect_uri: this.redirectUri() });
      const u = await this.me(t.access_token);
      if (u.id !== invite.broadcasterId) {
        await this.revoke(t.access_token);
        return `${page}?erreur=compte`;
      }
      const session = code32();
      await this.redis.set(`partners:session:${session}`, encrypt(JSON.stringify({ code: invite.inviteCode, token: t.access_token })), "EX", 1800);
      return `${page}?session=${session}`;
    } catch {
      return `${page}?erreur=twitch`;
    }
  }

  private webBase(language: string | null) {
    return (language ?? "").startsWith("fr") ? env().WEB_URL : `${env().WEB_URL}/en`;
  }

  // ------------------------------------------------- Envoi des messages

  /** Streamers Twitch qui ont assez de clips repérés (rang dans le titre), jamais contactés ni exclus */
  private async eligible() {
    const [rows, invited, excluded] = await Promise.all([
      this.prisma.scoutCandidate.findMany({
        where: { source: "TWITCH", status: { in: [...OPEN_STATUSES] }, rankHint: { not: null }, authorKey: { not: null }, game: { isActive: true } },
        select: { authorKey: true, authorName: true, language: true, game: { select: { name: true } } },
      }),
      this.prisma.scoutPartnerInvite.findMany({ select: { login: true } }),
      this.prisma.scoutExcludedAuthor.findMany({ where: { source: "TWITCH" }, select: { authorKey: true } }),
    ]);
    const skip = new Set([...invited.map((i) => i.login), ...excluded.map((e) => e.authorKey)]);
    const byLogin = new Map<string, { login: string; name: string; language: string | null; clipCount: number; games: Map<string, number> }>();
    for (const r of rows) {
      if (!r.authorKey || skip.has(r.authorKey)) continue;
      const s = byLogin.get(r.authorKey) ?? { login: r.authorKey, name: r.authorName, language: r.language, clipCount: 0, games: new Map() };
      s.clipCount++;
      s.games.set(r.game.name, (s.games.get(r.game.name) ?? 0) + 1);
      byLogin.set(r.authorKey, s);
    }
    return [...byLogin.values()]
      .filter((s) => s.clipCount >= env().SCOUTING_PARTNER_MIN_CLIPS)
      .sort((a, b) => b.clipCount - a.clipCount)
      .map((s) => ({ ...s, games: [...s.games.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g) }));
  }

  private dayKey() {
    return `partners:sent:${new Date().toISOString().slice(0, 10)}`;
  }

  /**
   * Envoie le message privé aux streamers éligibles (les plus fournis d'abord), dans la limite du jour. Un streamer n'est
   * contacté qu'une fois, que Twitch accepte le message ou non.
   */
  async sendInvites(actorId?: string, limit?: number): Promise<{ sent: number; failed: number; remaining: number }> {
    if (!(await this.redis.set("partners:send:lock", "1", "EX", 900, "NX"))) throw new BadRequestException("Un envoi est déjà en cours.");
    try {
      const s = await this.sender();
      if (!s) throw new BadRequestException("Connecte d'abord le compte Twitch qui envoie les messages.");
      const sentToday = Number(await this.redis.get(this.dayKey())) || 0;
      const quota = Math.max(0, Math.min(limit ?? env().SCOUTING_PARTNER_PER_DAY, env().SCOUTING_PARTNER_PER_DAY - sentToday));
      const all = await this.eligible();
      const batch = all.slice(0, quota);
      // Identifiants Twitch des chaînes (le message privé les demande), par lots de 100
      const ids = new Map<string, { id: string; name: string }>();
      for (let i = 0; i < batch.length; i += 100) {
        const q = new URLSearchParams();
        for (const b of batch.slice(i, i + 100)) q.append("login", b.login);
        const res = await this.helix(`/users?${q}`, await this.app());
        if (!res.ok) throw new BadRequestException(`Twitch : réponse ${res.status} à la recherche des chaînes.`);
        for (const u of ((await res.json()) as { data?: { id: string; login: string; display_name: string }[] }).data ?? []) ids.set(u.login.toLowerCase(), { id: u.id, name: u.display_name });
      }
      let sent = 0;
      let failed = 0;
      for (const st of batch) {
        const user = ids.get(st.login);
        if (!user || user.id === s.userId) continue;
        const inviteCode = code32();
        const { text } = partnerMessage({ name: user.name, clipCount: st.clipCount, games: st.games, url: `${this.webBase(st.language)}/partenaire/${inviteCode}`, language: st.language });
        const q = new URLSearchParams({ from_user_id: s.userId, to_user_id: user.id });
        const res = await this.helix(`/whispers?${q}`, s.accessToken, { method: "POST", body: JSON.stringify({ message: text }) });
        if (res.status === 401) throw new BadRequestException("Twitch refuse l'envoi : le compte d'envoi doit avoir un numéro de téléphone vérifié et l'autorisation « messages privés ». Reconnecte-le.");
        if (res.status === 429) break;
        const ok = res.status === 204;
        const error = ok ? null : res.status === 403 ? "Messages privés fermés aux inconnus, ou expéditeur bloqué" : `Refus de Twitch (${res.status})`;
        await this.prisma.scoutPartnerInvite.create({
          data: {
            broadcasterId: user.id, login: st.login, displayName: user.name.slice(0, 100), language: st.language, inviteCode,
            status: ok ? "SENT" : "FAILED", clipCount: st.clipCount, error, sentAt: ok ? new Date() : null,
          },
        });
        if (ok) {
          sent++;
          await this.redis.multi().incr(this.dayKey()).expire(this.dayKey(), 3 * 86_400).exec();
          await this.prisma.scoutCandidate.updateMany({ where: { source: "TWITCH", authorKey: st.login, status: "NEW" }, data: { status: "CONTACTED", contactedAt: new Date() } });
        } else failed++;
        await pause(400);
      }
      if (actorId || sent || failed) await this.audit.log(actorId ?? null, "partners.invites_sent", "scout_partner_invite", "batch", { sent, failed });
      return { sent, failed, remaining: Math.max(0, all.length - batch.length) };
    } finally {
      await this.redis.del("partners:send:lock");
    }
  }

  /** Chaque jour à 14 h (heure de Paris), si un compte d'envoi est connecté */
  @Cron("0 14 * * *", { timeZone: "Europe/Paris" })
  async daily() {
    if (!env().SCOUTING_PARTNER_DAILY || !this.twitchReady || !(await this.readSender())) return;
    await this.sendInvites().catch((e: Error) => this.logger.warn(`Streamers partenaires : ${e.message}`));
  }

  async overview(): Promise<PartnerOverviewDto> {
    const [s, eligible, invites, sentToday] = await Promise.all([
      this.readSender(),
      this.eligible(),
      this.prisma.scoutPartnerInvite.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
      this.redis.get(this.dayKey()),
    ]);
    return {
      sender: { connected: !!s, login: s?.login ?? null },
      twitchReady: this.twitchReady,
      daily: env().SCOUTING_PARTNER_DAILY,
      perDay: env().SCOUTING_PARTNER_PER_DAY,
      minClips: env().SCOUTING_PARTNER_MIN_CLIPS,
      sentToday: Number(sentToday) || 0,
      eligible: eligible.length,
      invites: invites.map((i) => ({
        id: i.id, login: i.login, displayName: i.displayName, status: i.status, clipCount: i.clipCount, importedClips: i.importedClips,
        sentAt: i.sentAt?.toISOString() ?? null, answeredAt: i.answeredAt?.toISOString() ?? null, error: i.error,
      })),
    };
  }

  // ------------------------------------------------- Page du streamer

  private async invite(code: string) {
    const invite = await this.prisma.scoutPartnerInvite.findUnique({ where: { inviteCode: code } });
    if (!invite || invite.status === "FAILED") throw new NotFoundException("Ce lien n'est plus valable.");
    return invite;
  }

  private openClips(login: string, ids?: string[]) {
    return this.prisma.scoutCandidate.findMany({
      where: { source: "TWITCH", authorKey: login, status: { in: [...OPEN_STATUSES] }, rankHint: { not: null }, ...(ids ? { id: { in: ids } } : {}) },
      include: { game: { include: { ranks: { orderBy: { order: "asc" } } } } },
      orderBy: { views: "desc" },
      take: 60,
    });
  }

  async invitation(code: string): Promise<PartnerInvitationDto> {
    const invite = await this.invite(code);
    const clips = invite.status === "DECLINED" ? [] : await this.openClips(invite.login);
    return {
      streamer: { name: invite.displayName, login: invite.login, url: `https://www.twitch.tv/${invite.login}` },
      status: invite.status,
      importedClips: invite.importedClips,
      clips: clips.map((c) => ({
        id: c.id, title: c.title, url: c.url, thumbnailUrl: c.thumbnailUrl, durationSec: c.durationSec, rankHint: c.rankHint,
        game: { slug: c.game.slug, name: c.game.name },
      })),
    };
  }

  async partnerAuthUrl(code: string) {
    const invite = await this.invite(code);
    if (invite.status === "DECLINED") throw new BadRequestException("Tu as refusé : rien n'est utilisé.");
    return this.authorizeUrl("channel:manage:clips", { kind: "partner", code: invite.inviteCode });
  }

  /**
   * Accord du streamer : les clips choisis sont téléchargés par l'API officielle de Twitch avec son autorisation, puis
   * attendent la validation de l'équipe (rang vérifié). Son nom de chaîne est crédité aux joueurs après leur réponse.
   */
  async accept(code: string, input: PartnerAcceptInput): Promise<PartnerAcceptResult> {
    const invite = await this.invite(code);
    const raw = await this.redis.get(`partners:session:${input.session}`);
    const session = raw ? (JSON.parse(decrypt(raw)) as { code: string; token: string }) : null;
    if (!session || session.code !== invite.inviteCode) throw new BadRequestException("Session expirée : reconnecte-toi avec Twitch.");
    const clips = await this.openClips(invite.login, input.clipIds);
    if (!clips.length) throw new BadRequestException("Aucun de ces clips n'est encore disponible.");

    // Adresses de téléchargement (10 clips par requête) ; seuls les clips de cette chaîne sont renvoyés par Twitch
    const urls = new Map<string, string>();
    for (let i = 0; i < clips.length; i += 10) {
      const q = new URLSearchParams({ editor_id: invite.broadcasterId, broadcaster_id: invite.broadcasterId });
      for (const c of clips.slice(i, i + 10)) q.append("clip_id", c.externalId);
      const res = await this.helix(`/clips/downloads?${q}`, session.token);
      if (!res.ok) throw new BadRequestException(`Twitch n'a pas donné accès aux clips (${res.status}).`);
      for (const d of ((await res.json()) as { data?: { clip_id: string; landscape_download_url: string | null; portrait_download_url: string | null }[] }).data ?? []) {
        const url = d.landscape_download_url ?? d.portrait_download_url;
        if (url) urls.set(d.clip_id, url);
      }
    }

    const uploaderId = (await this.readSender())?.adminId
      ?? (await this.prisma.user.findFirst({ where: { role: { in: ["OWNER", "ADMIN"] } }, select: { id: true }, orderBy: { createdAt: "asc" } }))?.id;
    if (!uploaderId) throw new BadRequestException("Aucun administrateur pour recevoir les clips.");

    let imported = 0;
    let failed = 0;
    for (const c of clips) {
      const url = urls.get(c.externalId);
      const rank = c.game.ranks.find((r) => r.tier === c.rankHint || r.name === c.rankHint);
      if (!url || !rank) { failed++; continue; }
      try {
        const res = await this.fetch(url);
        const size = Number(res.headers.get("content-length") ?? 0);
        if (!res.ok || size > CLIP_MAX_BYTES) { failed++; continue; }
        const body = Buffer.from(await res.arrayBuffer());
        if (!body.length || body.length > CLIP_MAX_BYTES) { failed++; continue; }
        const storageKey = `raw/${randomUUID()}.mp4`;
        await this.storage.uploadBuffer(storageKey, body, "video/mp4");
        const clip = await this.prisma.clip.create({
          data: {
            gameId: c.gameId, rankId: rank.id, uploaderId, source: "ADMIN", status: "PENDING_REVIEW", storageKey,
            durationSec: c.durationSec ?? 30, difficulty: 3, proofUrl: c.url.slice(0, 500),
            creditName: invite.displayName.slice(0, 100), creditUrl: `https://www.twitch.tv/${invite.login}`.slice(0, 300),
            // Accord du streamer pour l'utilisation dans le jeu (pas pour nos réseaux sociaux : accord séparé)
            creatorConsent: true,
          },
        });
        await this.prisma.scoutCandidate.update({ where: { id: c.id }, data: { status: "SUBMITTED", clipId: clip.id, answeredAt: new Date() } });
        void this.processing.enqueue(clip.id);
        imported++;
      } catch (e) {
        this.logger.warn(`Clip Twitch ${c.externalId} non importé : ${(e as Error).message}`);
        failed++;
      }
    }
    await this.prisma.scoutPartnerInvite.update({
      where: { id: invite.id },
      data: { status: "ACCEPTED", answeredAt: new Date(), importedClips: { increment: imported } },
    });
    await this.redis.del(`partners:session:${input.session}`);
    await this.revoke(session.token);
    await this.audit.system("partners.accepted", "scout_partner_invite", invite.id, { login: invite.login, imported, failed, clipIds: clips.map((c) => c.id) });
    return { imported, failed };
  }

  async decline(code: string) {
    const invite = await this.invite(code);
    if (invite.status === "ACCEPTED") throw new BadRequestException("Tu as déjà donné ton accord : écris-nous depuis la page Contact pour retirer tes clips.");
    await this.prisma.scoutPartnerInvite.update({ where: { id: invite.id }, data: { status: "DECLINED", answeredAt: new Date() } });
    await this.prisma.scoutCandidate.updateMany({ where: { source: "TWITCH", authorKey: invite.login, status: { in: [...OPEN_STATUSES] } }, data: { status: "DECLINED", answeredAt: new Date() } });
    await this.audit.system("partners.declined", "scout_partner_invite", invite.id, { login: invite.login });
  }
}

const SendBody = z.object({ limit: z.number().int().min(1).max(40).optional() }).strict().optional();

/** Administration : compte Twitch d'envoi, envoi des messages, suivi */
@Controller("admin/scouting/partners")
@Roles("ADMIN")
export class PartnersAdminController {
  constructor(private readonly partners: PartnersService) {}

  @Get()
  overview() {
    return this.partners.overview();
  }

  /** Adresse de connexion Twitch du compte qui enverra les messages privés */
  @Post("sender")
  @HttpCode(200)
  connect(@CurrentUser() user: AuthUser) {
    return this.partners.connectSender(user.sub);
  }

  @Delete("sender")
  @HttpCode(204)
  disconnect(@CurrentUser() user: AuthUser) {
    return this.partners.disconnectSender(user.sub);
  }

  @Post("send")
  @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 3 } })
  send(@CurrentUser() user: AuthUser, @Body(new ZodPipe(SendBody)) b: z.infer<typeof SendBody>) {
    return this.partners.sendInvites(user.sub, b?.limit);
  }
}

/** Page du streamer (sans compte RankGuess) et retour de Twitch */
@Controller("partners")
@Public()
@Throttle({ default: { ttl: 60_000, limit: 30 } })
export class PartnersController {
  constructor(private readonly partners: PartnersService) {}

  @Get("twitch/callback")
  async callback(@Query("code") code: string | undefined, @Query("state") state: string | undefined, @Query("error") error: string | undefined, @Res() res: Response) {
    res.redirect(await this.partners.callback(code, state, error));
  }

  @Get(":code")
  invitation(@Param("code", new ZodPipe(PartnerCode)) code: string) {
    return this.partners.invitation(code);
  }

  @Get(":code/twitch")
  async twitch(@Param("code", new ZodPipe(PartnerCode)) code: string, @Res() res: Response) {
    res.redirect(await this.partners.partnerAuthUrl(code));
  }

  @Post(":code/accept")
  @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  accept(@Param("code", new ZodPipe(PartnerCode)) code: string, @Body(new ZodPipe(PartnerAcceptInput)) b: PartnerAcceptInput) {
    return this.partners.accept(code, b);
  }

  @Post(":code/decline")
  @HttpCode(204)
  decline(@Param("code", new ZodPipe(PartnerCode)) code: string) {
    return this.partners.decline(code);
  }
}

@Module({
  imports: [ClipsModule],
  controllers: [PartnersAdminController, PartnersController],
  providers: [PartnersService],
  exports: [PartnersService],
})
export class PartnersModule {}
