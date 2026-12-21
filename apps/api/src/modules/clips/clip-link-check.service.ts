import { Inject, Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import type { Redis } from "ioredis";
import { clipLinkPageUrl, type ClipLinkProvider } from "@ranksight/shared";
import { env } from "../../config/env.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { REDIS } from "../../redis/redis.module.js";

const TIMEOUT_MS = 10_000;
/** Vérifications en parallèle (YouTube et Medal ne sont jamais sollicités plus que par quelques lecteurs) */
const CONCURRENCY = 3;
/** Clips vérifiés au plus par passage ; les moins récemment vérifiés d'abord */
const MAX_PER_RUN = 3000;
/** Un clip déjà vérifié depuis moins longtemps n'est pas revérifié par le passage de la nuit */
const RECHECK_MS = 20 * 3600_000;

/** OK : en ligne et intégrable · GONE : supprimée, privée ou plus intégrable · UNKNOWN : pas de réponse claire (réessayé plus tard) */
export type LinkState = "OK" | "GONE" | "UNKNOWN";
export type LinkInfo = { state: LinkState; title: string | null; authorName: string | null; authorUrl: string | null };

export type LinkCheckReport = { checked: number; available: number; unavailable: number; newlyUnavailable: number; unknown: number };

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/**
 * Disponibilité des vidéos des clips à lien, chez YouTube (oEmbed : 200 = en ligne et intégrable ; 400, 401, 403, 404 =
 * supprimée, privée ou intégration désactivée) et chez Medal (lecteur intégré : 200 = en ligne, 404 = supprimée).
 * Une vidéo devenue indisponible n'est plus tirée dans les parties (le défi du jour qui l'utilisait est remplacé) et
 * apparaît dans le filtre « Indisponibles » de l'administration, d'où elle se supprime. Vérification chaque nuit et à
 * la demande ; une réponse incertaine (panne, limite de requêtes) ne change rien.
 */
@Injectable()
export class ClipLinkCheckService {
  private readonly logger = new Logger(ClipLinkCheckService.name);
  /** Remplaçable dans les tests (faux serveurs YouTube / Medal) */
  fetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** État de la vidéo et, si elle est en ligne, son titre et son auteur (crédit d'un clip ajouté par l'équipe) */
  async inspect(provider: ClipLinkProvider, videoId: string): Promise<LinkInfo> {
    const none = { title: null, authorName: null, authorUrl: null };
    // TikTok répond de la même façon qu'une vidéo existe ou non (page et oEmbed) : état inconnu, jamais « supprimée »
    if (provider === "TIKTOK") return { state: "UNKNOWN", ...none };
    try {
      if (provider === "YOUTUBE") {
        const q = new URLSearchParams({ url: clipLinkPageUrl("YOUTUBE", videoId), format: "json" });
        const res = await this.fetch(`https://www.youtube.com/oembed?${q}`, { headers: { Accept: "application/json" } });
        if ([400, 401, 403, 404].includes(res.status)) return { state: "GONE", ...none };
        if (!res.ok) return { state: "UNKNOWN", ...none };
        const o = (await res.json()) as { title?: string; author_name?: string; author_url?: string };
        return { state: "OK", title: o.title ?? null, authorName: o.author_name ?? null, authorUrl: o.author_url ?? null };
      }
      const res = await this.fetch(`https://medal.tv/games/clips/clip/${encodeURIComponent(videoId)}`, {
        redirect: "manual",
        headers: { Accept: "text/html", "User-Agent": "Mozilla/5.0 (compatible; RankGuess link check)" },
      });
      if (res.status === 404 || res.status === 410) return { state: "GONE", ...none };
      if (res.status >= 300 && res.status < 400) {
        return { state: /not-found/.test(res.headers.get("location") ?? "") ? "GONE" : "UNKNOWN", ...none };
      }
      if (!res.ok) return { state: "UNKNOWN", ...none };
      const html = (await res.text()).slice(0, 400_000);
      const meta = (p: string) => new RegExp(`<meta[^>]+property="${p}"[^>]+content="([^"]*)"`).exec(html)?.[1];
      const title = meta("og:title")?.replace(/\s+-\s+Clipped with Medal\.tv$/i, "");
      const author = /\bby ([A-Za-z0-9_.-]{2,40}) and millions\b/.exec(decode(meta("og:description") ?? ""))?.[1];
      return {
        state: "OK",
        title: title ? decode(title) : null,
        authorName: author ?? null,
        authorUrl: author ? `https://medal.tv/u/${encodeURIComponent(author)}` : null,
      };
    } catch {
      return { state: "UNKNOWN", ...none };
    }
  }

  @Cron("20 5 * * *", { timeZone: "UTC" })
  async nightly() {
    if (!env().LINK_CHECK_DAILY) return;
    await this.checkAll(false).catch((e: Error) => this.logger.warn(`Vérification des liens : ${e.message}`));
  }

  /**
   * Vérifie les clips à lien (en attente ou acceptés, non supprimés). `force` : tous, même vérifiés récemment ;
   * `provider` : seulement YouTube ou Medal.
   */
  async checkAll(force: boolean, provider?: ClipLinkProvider): Promise<LinkCheckReport> {
    if (!(await this.redis.set("links:check:lock", "1", "EX", 1800, "NX"))) {
      throw new Error("Une vérification des liens est déjà en cours.");
    }
    const report: LinkCheckReport = { checked: 0, available: 0, unavailable: 0, newlyUnavailable: 0, unknown: 0 };
    try {
      const clips = await this.prisma.clip.findMany({
        where: {
          deletedAt: null,
          status: { in: ["APPROVED", "PENDING_REVIEW"] },
          // TikTok ne permet pas de vérifier une vidéo (voir inspect) : seulement YouTube et Medal
          linkProvider: provider ?? { in: ["YOUTUBE", "MEDAL"] },
          linkVideoId: { not: null },
          ...(force ? {} : { OR: [{ linkCheckedAt: null }, { linkCheckedAt: { lt: new Date(Date.now() - RECHECK_MS) } }] }),
        },
        select: { id: true, linkProvider: true, linkVideoId: true, linkUnavailableAt: true },
        orderBy: { linkCheckedAt: { sort: "asc", nulls: "first" } },
        take: MAX_PER_RUN,
      });
      let next = 0;
      const worker = async () => {
        while (next < clips.length) {
          const c = clips[next++];
          const { state } = await this.inspect(c.linkProvider!, c.linkVideoId!);
          report.checked++;
          if (state === "UNKNOWN") {
            report.unknown++;
            continue;
          }
          const now = new Date();
          if (state === "OK") report.available++;
          else {
            report.unavailable++;
            if (!c.linkUnavailableAt) report.newlyUnavailable++;
          }
          await this.prisma.clip.update({
            where: { id: c.id },
            data: { linkCheckedAt: now, linkUnavailableAt: state === "GONE" ? (c.linkUnavailableAt ?? now) : null },
          });
        }
      };
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, clips.length) }, worker));
      if (report.newlyUnavailable) this.logger.log(`${report.newlyUnavailable} clip(s) à lien devenus indisponibles`);
      return report;
    } finally {
      await this.redis.del("links:check:lock");
    }
  }
}
