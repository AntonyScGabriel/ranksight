// Clips à lien sans envoi d'un joueur et suivi de leurs vidéos : ajout direct par l'équipe d'un lien YouTube ou Medal
// public (publié aussitôt, auteur crédité, refusé si la vidéo n'est plus en ligne ou si son titre donne le rang) ;
// recherche YouTube « guess my rank » et ajout direct depuis la recherche ; vérification de disponibilité (vidéo
// supprimée : plus tirée dans les parties, filtre « Indisponibles », suppression groupée réservée aux administrateurs) ;
// filtre « Source » (fichier, YouTube, Medal). Faux serveurs YouTube et Medal : aucune requête réelle.
/* global process, URL, Response */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { cleanup, newUser, sql } from "./lib.mjs";

// Réglages lus une seule fois par l'API : fixés avant de créer le contexte Nest des tests. Clips à lien jouables (pour
// vérifier le filtre des vidéos indisponibles) ; sélection YouTube du jour : 3 places libres pour LoL
process.env.LINK_CLIPS_IN_GAMES = "true";
process.env.SCOUTING_GAMES = "lol";
process.env.SCOUTING_MIN_VIEWS = "30";
process.env.SCOUTING_LANGUAGES = "fr,en";
const [{ n: alreadyYoutube }] = await sql(
  "SELECT count(*)::int AS n FROM scout_candidates c JOIN games g ON g.id = c.game_id WHERE g.slug = 'lol' AND c.shortlisted_on = CURRENT_DATE AND c.source = 'YOUTUBE'",
);
process.env.SCOUTING_PER_GAME = String(Math.min(30, alreadyYoutube + 6));

const tag = randomBytes(3).toString("hex");
/** Identifiant de vidéo YouTube (11 caractères) ou Medal propre à ce passage des tests */
const yt = (k) => `Y${tag}${k}`.padEnd(11, "0").slice(0, 11);
const md = (k) => `M${tag}${k}`;
let admin;
let moderator;
let lol;
let app;
let services;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const medalPage = (title, author) =>
  new Response(
    `<html><head><meta property="og:title" content="${title} - Clipped with Medal.tv"/>` +
      `<meta property="og:description" content="12 Views - Watch ${title} by ${author} and millions of other League of Legends videos on Medal."/></head></html>`,
    { status: 200, headers: { "Content-Type": "text/html" } },
  );

/** Faux YouTube (oEmbed) et faux Medal : `gone` = vidéos supprimées, `titles` = titres renvoyés */
function fakeProviders(gone = new Set(), titles = {}) {
  return async (input) => {
    const url = new URL(String(input));
    if (url.host === "www.youtube.com" && url.pathname === "/oembed") {
      const id = new URL(url.searchParams.get("url")).searchParams.get("v");
      if (gone.has(id)) return new Response("Not Found", { status: 404 });
      return json({ title: titles[id] ?? "Guess my rank #lol", author_name: "PetiteChaîne", author_url: "https://www.youtube.com/@petitechaine" });
    }
    if (url.host === "medal.tv") {
      const id = url.pathname.split("/").pop();
      if (gone.has(id)) return new Response("introuvable", { status: 404 });
      return medalPage(titles[id] ?? "Clutch 1v3", "medaljoueur");
    }
    return new Response("introuvable", { status: 404 });
  };
}

async function linkClip(provider, videoId, over = {}) {
  const [row] = await sql(
    `INSERT INTO clips (id, game_id, rank_id, uploader_id, source, status, storage_key, link_provider, link_video_id, link_start_sec, duration_sec, processed_at, updated_at)
     VALUES (gen_random_uuid(), $1, $2, $3, 'ADMIN', 'APPROVED', $4, $5::"ClipLinkProvider", $6, $7, 20, now(), now()) RETURNING id`,
    [lol.id, lol.rank_id, admin.id, `link/${provider.toLowerCase()}/${videoId}/0`, provider, videoId, provider === "YOUTUBE" ? 0 : null],
  );
  if (over.unavailable) await sql("UPDATE clips SET link_unavailable_at = now() WHERE id = $1", [row.id]);
  return row.id;
}

before(async () => {
  [lol] = await sql("SELECT g.id, r.id AS rank_id FROM games g JOIN ranks r ON r.game_id = g.id WHERE g.slug = 'lol' ORDER BY r.\"order\" LIMIT 1");
  admin = await newUser("la");
  moderator = await newUser("lm");
  await sql("UPDATE users SET role = 'ADMIN' WHERE id = $1", [admin.id]);
  await sql("UPDATE users SET role = 'MODERATOR' WHERE id = $1", [moderator.id]);
  const { NestFactory } = await import("@nestjs/core");
  const { AppModule } = await import("../../dist/app.module.js");
  app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  const { AdminService } = await import("../../dist/modules/admin/admin.service.js");
  const { ClipLinkCheckService } = await import("../../dist/modules/clips/clip-link-check.service.js");
  const { ScoutingService } = await import("../../dist/modules/scouting/scouting.service.js");
  const { ScoutSources } = await import("../../dist/modules/scouting/scout-sources.js");
  const { PrismaService } = await import("../../dist/prisma/prisma.service.js");
  const { playableLinkWhere } = await import("../../dist/modules/clips/clip-video.js");
  services = {
    admin: app.get(AdminService), links: app.get(ClipLinkCheckService), scouting: app.get(ScoutingService), sources: app.get(ScoutSources),
    prisma: app.get(PrismaService), playableLinkWhere,
  };
});

after(async () => {
  await app?.close();
  await sql("DELETE FROM scout_candidates WHERE external_id LIKE $1", [`Y${tag}%`]);
  await sql("DELETE FROM scout_candidates WHERE external_id LIKE $1", [`test-${tag}-%`]);
  await sql("DELETE FROM clips WHERE uploader_id = $1", [admin.id]);
  await cleanup();
});

test("ajout direct d'un lien YouTube : publié aussitôt, passage choisi, chaîne créditée, sans accord ni promotion", async () => {
  services.links.fetch = fakeProviders();
  const clip = await services.admin.createLinkClip(admin.id, {
    gameId: lol.id, rankId: lol.rank_id, link: `https://www.youtube.com/watch?v=${yt("a")}&t=75`, durationSec: 20, difficulty: 2,
  });
  const [row] = await sql(
    "SELECT status, source, link_provider, link_start_sec, credit_name, credit_url, proof_url, creator_consent, promo_consent_at, link_checked_at, reviewer_id FROM clips WHERE id = $1",
    [clip.id],
  );
  assert.equal(row.status, "APPROVED");
  assert.equal(row.source, "ADMIN");
  assert.equal(row.link_provider, "YOUTUBE");
  assert.equal(row.link_start_sec, 75);
  assert.equal(row.credit_name, "PetiteChaîne");
  assert.equal(row.credit_url, "https://www.youtube.com/@petitechaine");
  assert.equal(row.proof_url, `https://www.youtube.com/watch?v=${yt("a")}`);
  assert.equal(row.creator_consent, false);
  assert.equal(row.promo_consent_at, null);
  assert.ok(row.link_checked_at);
  assert.equal(row.reviewer_id, admin.id);

  // Même passage de la même vidéo : refusé
  await assert.rejects(
    services.admin.createLinkClip(admin.id, { gameId: lol.id, rankId: lol.rank_id, link: `https://youtu.be/${yt("a")}?t=75`, durationSec: 20, difficulty: 3 }),
    /déjà dans RankGuess/,
  );
});

test("ajout direct refusé : vidéo supprimée, titre qui donne le rang, autre site", async () => {
  services.links.fetch = fakeProviders(new Set([yt("gone")]), { [yt("rank")]: "Diamond 2 jungle gameplay" });
  await assert.rejects(
    services.admin.createLinkClip(admin.id, { gameId: lol.id, rankId: lol.rank_id, link: `https://youtu.be/${yt("gone")}`, durationSec: 20, difficulty: 3 }),
    /plus disponible/,
  );
  await assert.rejects(
    services.admin.createLinkClip(admin.id, { gameId: lol.id, rankId: lol.rank_id, link: `https://youtu.be/${yt("rank")}`, durationSec: 20, difficulty: 3 }),
    /donne le rang \(Diamond\)/,
  );
  // Par l'API : un lien d'un autre site est refusé avant tout appel au fournisseur ; les joueurs n'ont pas accès
  const r = await moderator.s.post("/admin/clips/link", { gameId: lol.id, rankId: lol.rank_id, link: "https://vimeo.com/123456", durationSec: 20 });
  assert.equal(r.status, 400);
  assert.match(r.body.message, /YouTube, Medal et TikTok/);
  const player = await newUser("lp");
  assert.equal((await player.s.post("/admin/clips/link", { gameId: lol.id, rankId: lol.rank_id, link: `https://youtu.be/${yt("p")}`, durationSec: 20 })).status, 403);
});

test("ajout direct d'un lien Medal : clip entier, auteur Medal crédité", async () => {
  services.links.fetch = fakeProviders();
  const clip = await services.admin.createLinkClip(admin.id, {
    gameId: lol.id, rankId: lol.rank_id, link: `https://medal.tv/games/league-of-legends/clips/${md("ok1")}`, durationSec: 25, difficulty: 3,
  });
  const [row] = await sql("SELECT link_provider, link_start_sec, credit_name, credit_url FROM clips WHERE id = $1", [clip.id]);
  assert.equal(row.link_provider, "MEDAL");
  assert.equal(row.link_start_sec, null);
  assert.equal(row.credit_name, "medaljoueur");
  assert.equal(row.credit_url, "https://medal.tv/u/medaljoueur");
});

test("ajout direct d'un lien TikTok : clip entier, compte TikTok crédité, jamais marqué indisponible par la vérification", async () => {
  let called = 0;
  services.links.fetch = async () => { called++; return new Response("", { status: 200 }); };
  const id = `74${String(Date.now()).slice(-9)}${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
  const clip = await services.admin.createLinkClip(admin.id, {
    gameId: lol.id, rankId: lol.rank_id, link: `https://www.tiktok.com/@petit.joueur/video/${id}`, durationSec: 18, difficulty: 3,
  });
  const [row] = await sql("SELECT link_provider, link_video_id, link_start_sec, credit_name, credit_url, link_checked_at, status FROM clips WHERE id = $1", [clip.id]);
  assert.equal(row.link_provider, "TIKTOK");
  assert.equal(row.link_video_id, id);
  assert.equal(row.link_start_sec, null);
  assert.equal(row.status, "APPROVED");
  assert.equal(row.credit_name, "@petit.joueur");
  assert.equal(row.credit_url, "https://www.tiktok.com/@petit.joueur");
  assert.equal(called, 0, "TikTok n'est jamais interrogé (impossible de savoir si la vidéo existe)");
  await services.links.checkAll(true);
  const [after] = await sql("SELECT link_unavailable_at FROM clips WHERE id = $1", [clip.id]);
  assert.equal(after.link_unavailable_at, null);
  const listed = await admin.s.get(`/admin/clips?status=APPROVED&kind=TIKTOK`);
  assert.equal(listed.status, 200);
  assert.ok(listed.body.items.some((c) => c.id === clip.id));
  assert.equal(typeof listed.body.kinds.TIKTOK, "number");
  // Lien court : refusé (identifiant inconnu)
  await assert.rejects(services.admin.createLinkClip(admin.id, { gameId: lol.id, rankId: lol.rank_id, link: "https://vm.tiktok.com/ZMabcdef/", durationSec: 18, difficulty: 3 }), /TikTok/);
});

test("vérification des liens : vidéo supprimée signalée et plus tirée, filtres Source et Indisponibles, retour en ligne", async () => {
  const ok = await linkClip("MEDAL", md("ok2"));
  const gone = await linkClip("MEDAL", md("gone"));
  const ytGone = await linkClip("YOUTUBE", yt("ygone"));
  services.links.fetch = fakeProviders(new Set([md("gone"), yt("ygone")]));
  const report = await services.links.checkAll(true);
  assert.ok(report.newlyUnavailable >= 2, JSON.stringify(report));
  const state = async (id) => (await sql("SELECT link_checked_at, link_unavailable_at FROM clips WHERE id = $1", [id]))[0];
  assert.equal((await state(ok)).link_unavailable_at, null);
  assert.ok((await state(ok)).link_checked_at);
  assert.ok((await state(gone)).link_unavailable_at);
  assert.ok((await state(ytGone)).link_unavailable_at);

  // Plus jamais tirée dans les parties
  const playable = await services.prisma.clip.findMany({ where: { id: { in: [ok, gone, ytGone] }, ...services.playableLinkWhere() }, select: { id: true } });
  assert.deepEqual(playable.map((c) => c.id), [ok]);

  // Administration : filtres « Source » et « Indisponibles », compteurs, alerte de la vue d'ensemble
  const list = async (kind) => (await moderator.s.get(`/admin/clips?status=APPROVED&game=lol&kind=${kind}`)).body;
  const unavailable = await list("UNAVAILABLE");
  assert.ok(unavailable.items.some((c) => c.id === gone) && unavailable.items.some((c) => c.id === ytGone));
  assert.ok(!unavailable.items.some((c) => c.id === ok));
  assert.ok(unavailable.kinds.UNAVAILABLE >= 2);
  const medal = await list("MEDAL");
  assert.ok(medal.items.every((c) => c.linkProvider === "MEDAL"));
  assert.ok(medal.items.some((c) => c.id === ok));
  assert.ok((await list("FILE")).items.every((c) => c.linkProvider === null));
  assert.equal((await moderator.s.get("/admin/clips?status=APPROVED&kind=AUTRE")).status, 400);
  assert.ok((await moderator.s.get("/admin/stats/overview")).body.unavailableLinks >= 2);

  // La vidéo revient en ligne : de nouveau jouable
  services.links.fetch = fakeProviders(new Set([md("gone")]));
  await services.links.checkAll(true, "YOUTUBE");
  assert.equal((await state(ytGone)).link_unavailable_at, null);
  assert.ok((await state(gone)).link_unavailable_at);
});

test("suppression groupée des clips indisponibles : réservée aux administrateurs, par fournisseur", async () => {
  const gone = await linkClip("MEDAL", md("del"), { unavailable: true });
  const ytGone = await linkClip("YOUTUBE", yt("ydel"), { unavailable: true });
  assert.equal((await moderator.s.post("/admin/clips/delete-unavailable", { provider: "MEDAL" })).status, 403);
  const r = await admin.s.post("/admin/clips/delete-unavailable", { provider: "MEDAL" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.deleted >= 1);
  assert.equal((await sql("SELECT id FROM clips WHERE id = $1 AND deleted_at IS NULL", [gone])).length, 0);
  // YouTube non concerné par une suppression limitée à Medal
  assert.equal((await sql("SELECT id FROM clips WHERE id = $1 AND deleted_at IS NULL", [ytGone])).length, 1);
});

test("recherche YouTube : « guess my rank », rang de la description, épisodes ; ajout direct crédité, statut « Ajouté directement »", async () => {
  const { sources, scouting } = services;
  sources.twitch = { clientId: "", clientSecret: "" };
  sources.reddit = { clientId: "", clientSecret: "", userAgent: "test" };
  sources.youtube = { apiKey: "cle-test" };
  const video = (k, over = {}) => ({
    id: yt(k),
    snippet: { title: "Guess my rank #lol", channelId: `UC${tag}chaine`, channelTitle: "PetiteChaîne", publishedAt: new Date().toISOString(), liveBroadcastContent: "none" },
    contentDetails: { duration: "PT45S" }, statistics: { viewCount: "800" }, status: { embeddable: true, privacyStatus: "public", madeForKids: false },
    ...over,
  });
  const videos = [
    video("ok"),
    video("rank", { snippet: { ...video("x").snippet, title: "Guess my rank (Diamond) #lol" } }),
    video("noask", { snippet: { ...video("x").snippet, title: "Insane pentakill #lol" } }),
    video("long", { contentDetails: { duration: "PT4M10S" } }),
    video("episode", { snippet: { ...video("x").snippet, title: "Guess the elo #7 (Iron to Challenger)" }, contentDetails: { duration: "PT18M" } }),
    video("desc", { snippet: { ...video("x").snippet, title: "Clean outplay #lol", description: "Ranked game #diamond #leagueoflegends" } }),
    video("tags", { snippet: { ...video("x").snippet, title: "Clean outplay #lol", description: "", tags: ["iron", "gold", "diamond"] } }),
    video("embed", { status: { embeddable: false, privacyStatus: "public" } }),
    video("cam", { snippet: { ...video("x").snippet, title: "guess my rank facecam" } }),
  ];
  const queries = [];
  sources.fetch = async (input) => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get("key"), "cle-test");
    if (url.pathname === "/youtube/v3/search") {
      queries.push(url.searchParams.get("q"));
      assert.equal(url.searchParams.get("videoEmbeddable"), "true");
      return json({ items: url.searchParams.get("q").includes("league") ? videos.map((v) => ({ id: { videoId: v.id } })) : [] });
    }
    if (url.pathname === "/youtube/v3/videos") {
      const ids = url.searchParams.get("id").split(",");
      return json({ items: videos.filter((v) => ids.includes(v.id)) });
    }
    return new Response("introuvable", { status: 404 });
  };
  services.links.fetch = fakeProviders();

  const r = await scouting.search(true);
  assert.equal(r.errors, null);
  assert.ok(queries.includes("guess my rank league of legends"));
  assert.ok(queries.includes("guess the elo league of legends"));
  const rows = await sql("SELECT id, external_id, rank_hint, shortlisted_on, author_name, author_url FROM scout_candidates WHERE external_id LIKE $1 ORDER BY external_id", [`Y${tag}%`]);
  // Gardés : demande le rang (court ou épisode « guess the … ») ; rang unique dans la description. Écartés : rang dans le
  // titre d'une vidéo courte, ni demande ni rang, plusieurs rangs en mots-clés, non intégrable, caméra
  assert.deepEqual(rows.map((x) => x.external_id), [yt("desc"), yt("episode"), yt("long"), yt("ok")].sort());
  assert.equal(rows.find((x) => x.external_id === yt("desc")).rank_hint, "Diamond");
  const cand = rows.find((x) => x.external_id === yt("ok"));
  assert.equal(cand.rank_hint, null);
  assert.ok(cand.shortlisted_on);
  assert.equal(cand.author_url, `https://www.youtube.com/channel/UC${tag}chaine`);

  const ov = await admin.s.get("/admin/scouting");
  assert.equal(typeof ov.body.sources.youtube, "boolean");
  const listed = (await admin.s.get("/admin/scouting/candidates?status=NEW&game=lol")).body.find((c) => c.id === cand.id);
  assert.equal(listed.importable, true);

  // Passage au-delà de la fin de la vidéo : refusé
  await assert.rejects(scouting.importCandidate(cand.id, { rankId: lol.rank_id, startSec: 40, durationSec: 20, difficulty: 3 }, admin.id), /dépasse la fin/);
  const done = await scouting.importCandidate(cand.id, { rankId: lol.rank_id, startSec: 5, durationSec: 20, difficulty: 3 }, admin.id);
  assert.equal(done.status, "IMPORTED");
  assert.equal(done.importable, false);
  const [clip] = await sql("SELECT status, source, link_video_id, link_start_sec, credit_name, credit_url, proof_url FROM clips WHERE id = $1", [done.clipId]);
  assert.equal(clip.status, "APPROVED");
  assert.equal(clip.link_video_id, yt("ok"));
  assert.equal(clip.link_start_sec, 5);
  assert.equal(clip.credit_name, "PetiteChaîne");
  assert.equal(clip.credit_url, `https://www.youtube.com/channel/UC${tag}chaine`);
  assert.equal(clip.proof_url, `https://www.youtube.com/watch?v=${yt("ok")}`);
  await assert.rejects(scouting.importCandidate(cand.id, { rankId: lol.rank_id, startSec: 5, durationSec: 20, difficulty: 3 }, admin.id), /déjà/);
  assert.equal((await admin.s.post(`/admin/scouting/candidates/${cand.id}/status`, { status: "DISMISSED" })).status, 409);

  // Épisode : un passage par clip, ajoutés un par un, chacun une seule fois ; passage au-delà de la fin refusé
  const ep = rows.find((x) => x.external_id === yt("episode"));
  const epListed = (await admin.s.get("/admin/scouting/candidates?status=NEW&game=lol")).body.find((c) => c.id === ep.id);
  assert.equal(epListed.episode, true);
  const first = await scouting.importCandidate(ep.id, { rankId: lol.rank_id, startSec: 30, durationSec: 25, difficulty: 3 }, admin.id);
  assert.equal(first.status, "IMPORTED");
  assert.equal(first.importable, true);
  const second = await scouting.importCandidate(ep.id, { rankId: lol.rank_id, startSec: 600, durationSec: 30, difficulty: 3 }, admin.id);
  assert.notEqual(second.clipId, first.clipId);
  await assert.rejects(scouting.importCandidate(ep.id, { rankId: lol.rank_id, startSec: 600, durationSec: 30, difficulty: 3 }, admin.id), /déjà/);
  await assert.rejects(scouting.importCandidate(ep.id, { rankId: lol.rank_id, startSec: 1075, durationSec: 30, difficulty: 3 }, admin.id), /dépasse la fin/);
  const epClips = await sql("SELECT link_start_sec FROM clips WHERE link_video_id = $1 ORDER BY link_start_sec", [yt("episode")]);
  assert.deepEqual(epClips.map((c) => c.link_start_sec), [30, 600]);

  // Twitch et Reddit : jamais d'ajout direct, la demande d'accord reste obligatoire
  const [reddit] = await sql(
    `INSERT INTO scout_candidates (id, source, external_id, game_id, url, title, author_name, author_url, duration_sec, views, published_at, score, updated_at, author_key)
     VALUES (gen_random_uuid(), 'REDDIT', $1, $2, 'https://www.reddit.com/r/x/comments/1/', 'Gold 3 play', 'rl', 'https://www.reddit.com/user/rl', 20, 50, now(), 1, now(), 'rl') RETURNING id`,
    [`test-${tag}-reddit`, lol.id],
  );
  await assert.rejects(scouting.importCandidate(reddit.id, { rankId: lol.rank_id, startSec: 0, durationSec: 20, difficulty: 3 }, admin.id), /demande l'accord/);
});
