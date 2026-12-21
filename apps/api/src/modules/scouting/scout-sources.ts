import { Injectable } from "@nestjs/common";
import { fromReddit, fromTwitch, fromYouTube, type RedditPost, type ScoutFound, type TwitchClip, type YouTubeVideo } from "@ranksight/shared";
import { env } from "../../config/env.js";

const TWITCH_AUTH = "https://id.twitch.tv/oauth2/token";
const TWITCH_API = "https://api.twitch.tv/helix";
const REDDIT_AUTH = "https://www.reddit.com/api/v1/access_token";
const REDDIT_API = "https://oauth.reddit.com";
const YOUTUBE_API = "https://www.googleapis.com/youtube/v3";
const TIMEOUT_MS = 15_000;

type Token = { value: string; expiresAt: number };

export class SourceError extends Error {}

/**
 * Appels aux API officielles : Twitch Helix (jeton d'application, « Get Clips » et « Get Users »), Reddit (jeton
 * d'application, listing « top » d'un subreddit) et YouTube Data v3 (clé d'API, « search » puis « videos »). Lecture
 * seule, aucun téléchargement de vidéo.
 */
@Injectable()
export class ScoutSources {
  twitch = { clientId: env().TWITCH_CLIENT_ID, clientSecret: env().TWITCH_CLIENT_SECRET };
  reddit = { clientId: env().REDDIT_CLIENT_ID, clientSecret: env().REDDIT_CLIENT_SECRET, userAgent: env().REDDIT_USER_AGENT };
  youtube = { apiKey: env().YOUTUBE_API_KEY };
  /** Remplaçable dans les tests (faux serveurs Twitch / Reddit) */
  fetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });

  private twitchToken: Token | null = null;
  private redditToken: Token | null = null;

  get twitchReady() {
    return !!(this.twitch.clientId && this.twitch.clientSecret);
  }

  get redditReady() {
    return !!(this.reddit.clientId && this.reddit.clientSecret);
  }

  get youtubeReady() {
    return !!this.youtube.apiKey;
  }

  /**
   * Vidéos YouTube publiques et intégrables publiées depuis `since` pour chaque recherche (« guess my rank valorant »…),
   * courtes (moins de 4 min) ou de toute durée (épisodes « guess the rank »), avec durée, vues, description et statut.
   * Un jour sur deux, les plus récentes plutôt que les plus pertinentes, pour trouver du nouveau à chaque recherche.
   * Coût : 100 unités par recherche et 1 par lot de 50 vidéos (quota gratuit : 10 000 unités par jour).
   */
  async youtubeVideos(queries: string[], since: Date, duration: "short" | "any" = "short", now = new Date()): Promise<ScoutFound[]> {
    const ids = new Set<string>();
    const order = now.getUTCDate() % 2 ? "date" : "relevance";
    for (const q of queries) {
      const p = new URLSearchParams({
        part: "id", type: "video", q, maxResults: "50", order, videoEmbeddable: "true", videoDuration: duration,
        safeSearch: "strict", publishedAfter: since.toISOString(),
      });
      const res = await this.youtubeGet<{ items?: { id?: { videoId?: string } }[] }>(`/search?${p}`);
      for (const it of res.items ?? []) if (it.id?.videoId) ids.add(it.id.videoId);
    }
    const list = [...ids];
    const found: ScoutFound[] = [];
    for (let i = 0; i < list.length; i += 50) {
      const p = new URLSearchParams({ part: "snippet,contentDetails,statistics,status", id: list.slice(i, i + 50).join(",") });
      const res = await this.youtubeGet<{ items?: YouTubeVideo[] }>(`/videos?${p}`);
      for (const v of res.items ?? []) {
        const f = fromYouTube(v);
        if (f) found.push(f);
      }
    }
    return found;
  }

  private async youtubeGet<T>(path: string): Promise<T> {
    const sep = path.includes("?") ? "&" : "?";
    const res = await this.fetch(`${YOUTUBE_API}${path}${sep}key=${encodeURIComponent(this.youtube.apiKey)}`, { headers: { Accept: "application/json" } });
    if (res.status === 400 || res.status === 403) {
      const body = (await res.json().catch(() => ({}))) as { error?: { errors?: { reason?: string }[] } };
      const reason = body.error?.errors?.[0]?.reason ?? "";
      throw new SourceError(/quota/i.test(reason) ? "YouTube : quota du jour atteint" : `YouTube : clé refusée (${reason || res.status})`);
    }
    if (!res.ok) throw new SourceError(`YouTube : réponse ${res.status}`);
    return (await res.json()) as T;
  }

  /** Clips Twitch d'un jeu créés pendant la fenêtre donnée, avec l'adresse de la chaîne filmée */
  async twitchClips(gameId: string, since: Date, until: Date): Promise<ScoutFound[]> {
    const clips: TwitchClip[] = [];
    let cursor: string | undefined;
    const pages = Math.ceil(env().SCOUTING_MAX_CLIPS / 100);
    for (let page = 0; page < pages; page++) {
      const q = new URLSearchParams({ game_id: gameId, started_at: since.toISOString(), ended_at: until.toISOString(), first: "100" });
      if (cursor) q.set("after", cursor);
      const res = await this.twitchGet<{ data: TwitchClip[]; pagination?: { cursor?: string } }>(`/clips?${q}`);
      clips.push(...res.data);
      cursor = res.pagination?.cursor;
      if (!cursor || !res.data.length) break;
    }
    const logins = new Map<string, string>();
    const types = new Map<string, string>();
    const ids = [...new Set(clips.map((c) => c.broadcaster_id))];
    for (let i = 0; i < ids.length; i += 100) {
      const q = new URLSearchParams();
      for (const id of ids.slice(i, i + 100)) q.append("id", id);
      const res = await this.twitchGet<{ data: { id: string; login: string; broadcaster_type: string }[] }>(`/users?${q}`);
      for (const u of res.data) {
        logins.set(u.id, u.login);
        types.set(u.id, u.broadcaster_type);
      }
    }
    return clips.map((c) => fromTwitch(c, logins, types));
  }

  /**
   * Nombre d'abonnés de chaque chaîne (total seulement, sans la liste). Twitch peut le refuser au jeton d'application :
   * le nombre est alors inconnu (null) et seul le statut de partenaire sert à écarter les créateurs connus.
   */
  async twitchFollowers(broadcasterIds: string[]): Promise<{ totals: Map<string, number>; available: boolean }> {
    const totals = new Map<string, number>();
    for (const id of [...new Set(broadcasterIds)]) {
      try {
        const res = await this.twitchGet<{ total: number }>(`/channels/followers?${new URLSearchParams({ broadcaster_id: id, first: "1" })}`);
        if (typeof res.total === "number") totals.set(id, res.total);
      } catch (e) {
        if (e instanceof SourceError && /401|403/.test(e.message)) return { totals, available: false };
        throw e;
      }
    }
    return { totals, available: true };
  }

  /** Meilleurs posts vidéo du jour d'un subreddit */
  async redditTop(subreddit: string): Promise<ScoutFound[]> {
    const token = await this.redditAccess();
    const res = await this.fetch(`${REDDIT_API}/r/${encodeURIComponent(subreddit)}/top?t=day&limit=100&raw_json=1`, {
      headers: { Authorization: `Bearer ${token}`, "User-Agent": this.reddit.userAgent },
    });
    if (res.status === 401) this.redditToken = null;
    if (!res.ok) throw new SourceError(`Reddit r/${subreddit} : réponse ${res.status}`);
    const body = (await res.json()) as { data?: { children?: { data: RedditPost }[] } };
    return (body.data?.children ?? []).map((c) => fromReddit(c.data)).filter((f): f is ScoutFound => !!f);
  }

  private async twitchGet<T>(path: string): Promise<T> {
    const token = await this.twitchAccess();
    const res = await this.fetch(TWITCH_API + path, { headers: { "Client-Id": this.twitch.clientId, Authorization: `Bearer ${token}` } });
    if (res.status === 401) this.twitchToken = null;
    if (!res.ok) throw new SourceError(`Twitch : réponse ${res.status}`);
    return (await res.json()) as T;
  }

  private async twitchAccess(): Promise<string> {
    if (this.twitchToken && this.twitchToken.expiresAt > Date.now()) return this.twitchToken.value;
    const body = new URLSearchParams({ client_id: this.twitch.clientId, client_secret: this.twitch.clientSecret, grant_type: "client_credentials" });
    const res = await this.fetch(TWITCH_AUTH, { method: "POST", body });
    if (!res.ok) throw new SourceError(res.status === 400 || res.status === 403 ? "Twitch : clés refusées" : `Twitch : connexion impossible (${res.status})`);
    const t = (await res.json()) as { access_token: string; expires_in: number };
    this.twitchToken = { value: t.access_token, expiresAt: Date.now() + (t.expires_in - 300) * 1000 };
    return t.access_token;
  }

  private async redditAccess(): Promise<string> {
    if (this.redditToken && this.redditToken.expiresAt > Date.now()) return this.redditToken.value;
    const basic = Buffer.from(`${this.reddit.clientId}:${this.reddit.clientSecret}`).toString("base64");
    const res = await this.fetch(REDDIT_AUTH, {
      method: "POST",
      headers: { Authorization: `Basic ${basic}`, "User-Agent": this.reddit.userAgent },
      body: new URLSearchParams({ grant_type: "client_credentials" }),
    });
    if (!res.ok) throw new SourceError(res.status === 401 || res.status === 403 ? "Reddit : clés refusées ou accès à l'API non approuvé" : `Reddit : connexion impossible (${res.status})`);
    const t = (await res.json()) as { access_token: string; expires_in: number };
    this.redditToken = { value: t.access_token, expiresAt: Date.now() + (t.expires_in - 300) * 1000 };
    return t.access_token;
  }
}
