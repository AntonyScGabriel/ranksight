// Recherche de clips sur Twitch et Reddit : réservée aux administrateurs ; demande d'accord avec un lien d'invitation ;
// le clip n'entre dans RankSight que si son auteur le propose lui-même (en attente de validation, jamais accepté
// d'office) ; invitation utilisable une seule fois et pour le bon jeu ; recherche contre de faux serveurs Twitch et
// Reddit (filtres, auteur à contacter = chaîne filmée, sélection limitée par jeu, pas de doublon au passage suivant).
/* global process, URL, Response, fetch */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { cleanup, newUser, sql } from "./lib.mjs";

const tag = randomBytes(3).toString("hex");
const VIDEO = "dQw4w9WgXcQ";
let admin;
let moderator;
let player;
let lol;
let rl;
/** Début des tests en heure UTC de la base (colonnes sans fuseau) */
let runsBefore;

async function insertCandidate(game, overrides = {}) {
  const c = {
    source: "REDDIT", externalId: `test-${tag}-${randomBytes(3).toString("hex")}`, title: "Gold 3 flip reset", author: "rl_player",
    language: null, ...overrides,
  };
  const [row] = await sql(
    `INSERT INTO scout_candidates (id, source, external_id, game_id, url, title, author_name, author_url, language, duration_sec, views,
       published_at, score, shortlisted_on, updated_at, author_key)
     VALUES (gen_random_uuid(), $1::"ScoutSource", $2, $3, $4, $5, $6, $7, $8, 20, 500, now(), 3, CURRENT_DATE, now(), $9) RETURNING id`,
    [c.source, c.externalId, game.id, `https://www.reddit.com/r/test/comments/${c.externalId}/`, c.title, c.author, `https://www.reddit.com/user/${c.author}`, c.language, c.author.toLowerCase()],
  );
  return row.id;
}

before(async () => {
  [{ t: runsBefore }] = await sql("SELECT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS.MS') AS t");
  [lol] = await sql("SELECT g.id, r.id AS rank_id FROM games g JOIN ranks r ON r.game_id = g.id WHERE g.slug = 'lol' ORDER BY r.\"order\" LIMIT 1");
  [rl] = await sql("SELECT g.id, r.id AS rank_id FROM games g JOIN ranks r ON r.game_id = g.id WHERE g.slug = 'rocket-league' ORDER BY r.\"order\" LIMIT 1");
  admin = await newUser("sa");
  moderator = await newUser("sm");
  player = await newUser("sp");
  await sql("UPDATE users SET role = 'ADMIN' WHERE id = $1", [admin.id]);
  await sql("UPDATE users SET role = 'MODERATOR' WHERE id = $1", [moderator.id]);
});

after(async () => {
  await sql("DELETE FROM scout_candidates WHERE external_id LIKE $1", [`test-${tag}-%`]);
  await sql("DELETE FROM scout_runs WHERE started_at >= $1::timestamp", [runsBefore]);
  await sql("DELETE FROM scout_excluded_authors WHERE author_key LIKE $1", [`%${tag}%`]);
  await sql("DELETE FROM clips WHERE uploader_id = $1", [player.id]);
  await cleanup();
});

test("réservé aux administrateurs : ni la modération ni les joueurs", async () => {
  assert.equal((await moderator.s.get("/admin/scouting")).status, 403);
  assert.equal((await player.s.get("/admin/scouting/candidates")).status, 403);
  const r = await admin.s.get("/admin/scouting");
  assert.equal(r.status, 200);
  assert.equal(typeof r.body.sources.twitch, "boolean");
});

test("demande d'accord : lien d'invitation unique, messagerie Reddit préremplie, rien n'est repris sans l'envoi de l'auteur", async () => {
  const id = await insertCandidate(rl);
  const list = await admin.s.get("/admin/scouting/candidates?status=NEW&game=rocket-league");
  assert.ok(list.body.some((c) => c.id === id));

  const m = await admin.s.post(`/admin/scouting/candidates/${id}/message`);
  assert.equal(m.status, 200);
  const code = new URL(m.body.inviteUrl).searchParams.get("invitation");
  assert.match(code, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(m.body.prefilled, true);
  const compose = new URL(m.body.contactUrl);
  assert.equal(compose.searchParams.get("to"), "rl_player");
  assert.ok(compose.searchParams.get("message").includes(m.body.inviteUrl));
  // Même lien si le message est préparé une seconde fois
  const again = await admin.s.post(`/admin/scouting/candidates/${id}/message`);
  assert.equal(again.body.inviteUrl, m.body.inviteUrl);

  assert.equal((await admin.s.post(`/admin/scouting/candidates/${id}/status`, { status: "CONTACTED" })).body.status, "CONTACTED");

  // L'auteur ouvre l'invitation sans être connecté
  const anon = await fetch(`${process.env.API_URL ?? "http://localhost:4000/v1"}/scouting/invitations/${code}`);
  assert.equal(anon.status, 200);
  const inv = await anon.json();
  assert.equal(inv.game.id, rl.id);
  assert.equal(inv.source, "REDDIT");

  const base = { rankId: rl.rank_id, inGamePseudo: "Joueur", durationSec: 20, ownsRights: true, invitation: code };
  // Mauvais jeu : refusé
  const wrong = await player.s.post("/clips", { ...base, gameId: lol.id, rankId: lol.rank_id, link: `https://youtu.be/${VIDEO}?t=1` });
  assert.equal(wrong.status, 400);
  // Envoi par l'auteur : clip en attente de validation, relié à l'invitation
  const ok = await player.s.post("/clips", { ...base, gameId: rl.id, link: `https://youtu.be/${VIDEO}?t=2` });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.status, "PENDING");
  const [cand] = await sql("SELECT status, clip_id FROM scout_candidates WHERE id = $1", [id]);
  assert.equal(cand.status, "SUBMITTED");
  assert.equal(cand.clip_id, ok.body.id);
  const [clip] = await sql("SELECT status, uploader_id, promo_consent_at FROM clips WHERE id = $1", [ok.body.id]);
  assert.equal(clip.status, "PENDING_REVIEW");
  assert.equal(clip.uploader_id, player.id);
  assert.equal(clip.promo_consent_at, null);

  // Invitation utilisée : plus valable, ni à l'ouverture ni pour un second envoi
  assert.equal((await player.s.get(`/scouting/invitations/${code}`)).status, 404);
  assert.equal((await player.s.post("/clips", { ...base, gameId: rl.id, link: `https://youtu.be/${VIDEO}?t=3` })).status, 400);
  // Le suivi à la main ne peut plus toucher un clip proposé par son auteur
  assert.equal((await admin.s.post(`/admin/scouting/candidates/${id}/status`, { status: "DISMISSED" })).status, 409);
});

test("clip écarté : le lien d'invitation ne fonctionne plus ; message en français pour une chaîne francophone", async () => {
  const id = await insertCandidate(lol, { source: "TWITCH", author: "StreamerFR", language: "fr" });
  const m = await admin.s.post(`/admin/scouting/candidates/${id}/message`);
  assert.equal(m.body.lang, "fr");
  assert.equal(m.body.prefilled, false);
  assert.equal(m.body.contactUrl, "https://www.reddit.com/user/StreamerFR/about");
  const code = new URL(m.body.inviteUrl).searchParams.get("invitation");
  assert.equal((await admin.s.post(`/admin/scouting/candidates/${id}/status`, { status: "DISMISSED", note: "rang illisible" })).body.status, "DISMISSED");
  assert.equal((await player.s.get(`/scouting/invitations/${code}`)).status, 404);
  assert.equal((await admin.s.post(`/admin/scouting/candidates/${id}/message`)).status, 409);
  assert.equal((await player.s.get("/scouting/invitations/pas-un-code")).status, 400);
});

test("caméra visible ou créateur connu : l'auteur est exclu, ses autres clips écartés, retrait possible de la liste", async () => {
  const author = `cam_${tag}`;
  const first = await insertCandidate(rl, { author });
  const second = await insertCandidate(rl, { author });
  assert.equal((await moderator.s.post(`/admin/scouting/candidates/${first}/status`, { status: "DISMISSED", excludeAuthor: "CAMERA" })).status, 403);
  // Exclure un auteur n'a de sens qu'en écartant son clip
  assert.equal((await admin.s.post(`/admin/scouting/candidates/${first}/status`, { status: "CONTACTED", excludeAuthor: "CAMERA" })).status, 400);
  const r = await admin.s.post(`/admin/scouting/candidates/${first}/status`, { status: "DISMISSED", note: "Caméra visible", excludeAuthor: "CAMERA" });
  assert.equal(r.body.status, "DISMISSED");
  const [other] = await sql("SELECT status FROM scout_candidates WHERE id = $1", [second]);
  assert.equal(other.status, "DISMISSED");
  const list = await admin.s.get("/admin/scouting/excluded");
  const entry = list.body.find((a) => a.authorKey === author);
  assert.equal(entry.reason, "CAMERA");
  assert.equal(entry.source, "REDDIT");
  assert.equal((await admin.s.del(`/admin/scouting/excluded/${entry.id}`)).status, 204);
  assert.ok(!(await admin.s.get("/admin/scouting/excluded")).body.some((a) => a.authorKey === author));
});

test("recherche : API Twitch et Reddit simulées, filtres, chaîne filmée contactée, sélection limitée, aucun doublon", async () => {
  // Sélection du jour : 2 places libres pour LoL, quelle que soit la sélection déjà faite aujourd'hui dans la base de test
  const [{ n: already }] = await sql("SELECT count(*)::int AS n FROM scout_candidates c JOIN games g ON g.id = c.game_id WHERE g.slug = 'lol' AND c.shortlisted_on = CURRENT_DATE");
  process.env.SCOUTING_PER_GAME = String(already + 2);
  process.env.SCOUTING_MIN_VIEWS = "30";
  const { NestFactory } = await import("@nestjs/core");
  const { AppModule } = await import("../../dist/app.module.js");
  const { ScoutingService } = await import("../../dist/modules/scouting/scouting.service.js");
  const { ScoutSources } = await import("../../dist/modules/scouting/scout-sources.js");
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  try {
    const sources = app.get(ScoutSources);
    const scouting = app.get(ScoutingService);
    sources.twitch = { clientId: "id-test", clientSecret: "secret-test" };
    sources.reddit = { clientId: "id-test", clientSecret: "secret-test", userAgent: "test" };
    const clip = (id, over = {}) => ({
      id: `test-${tag}-${id}`, url: `https://clips.twitch.tv/${id}`, broadcaster_id: "42", broadcaster_name: "StreamerFR", creator_name: "Spectateur",
      game_id: "21779", language: "fr", title: `Pentakill ${id}`, view_count: 500, created_at: new Date().toISOString(), thumbnail_url: "", duration: 25, ...over,
    });
    const twitchClips = {
      21779: [
        clip("a", { view_count: 900, title: "Pentakill en Diamond" }), clip("b", { title: "Outplay Gold 2" }), clip("c", { view_count: 100, title: "Iron 4 moment" }),
        clip("sansrang"), clip("cam", { title: "Diamond 1 facecam" }), clip("court", { duration: 3, title: "Gold" }), clip("peu", { view_count: 5, title: "Gold" }),
        clip("de", { language: "de", title: "Gold" }),
        // Créateurs connus : chaîne partenaire, chaîne très suivie ; auteur exclu par l'administration
        clip("partenaire", { broadcaster_id: "43", broadcaster_name: "Partenaire", title: "Gold 1 play" }),
        clip("star", { broadcaster_id: "44", broadcaster_name: "Star", title: "Gold 2 play" }),
        clip("exclu", { broadcaster_id: "45", broadcaster_name: `Cam${tag}`, title: "Gold 3 play" }),
      ],
      30921: [],
    };
    const post = (id, over = {}) => ({
      id: `test-${tag}-${id}`, title: `Gold 3 ${id}`, author: "rl_player", permalink: `/r/RocketLeague/comments/${id}/`, score: 300,
      created_utc: Date.now() / 1000, is_video: true, media: { reddit_video: { duration: 15 } }, ...over,
    });
    const reddit = { RocketLeague: [post("r1"), post("r2", { title: "Insane ceiling shot" }), post("texte", { is_video: false }), post("adulte", { over_18: true })], leagueoflegends: [] };
    const calls = [];
    sources.fetch = async (input) => {
      const url = new URL(String(input));
      calls.push(url.host + url.pathname);
      const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
      if (url.host === "id.twitch.tv" || url.pathname === "/api/v1/access_token") return json({ access_token: "jeton", expires_in: 3600 });
      if (url.pathname === "/helix/clips") return json({ data: twitchClips[url.searchParams.get("game_id")] ?? [], pagination: {} });
      if (url.pathname === "/helix/users") {
        const users = { 42: ["streamerfr", "affiliate"], 43: ["partenaire", "partner"], 44: ["star", "affiliate"], 45: [`cam${tag}`, ""] };
        return json({ data: url.searchParams.getAll("id").map((id) => ({ id, login: users[id][0], broadcaster_type: users[id][1] })) });
      }
      if (url.pathname === "/helix/channels/followers") {
        return json({ total: { 42: 1200, 43: 900, 44: 250_000, 45: 10 }[url.searchParams.get("broadcaster_id")], data: [] });
      }
      const sub = url.pathname.match(/^\/r\/([^/]+)\/top$/)?.[1];
      if (sub) return json({ data: { children: (reddit[sub] ?? []).map((data) => ({ data })) } });
      return new Response("introuvable", { status: 404 });
    };

    await sql("INSERT INTO scout_excluded_authors (id, source, author_key, author_name, reason) VALUES (gen_random_uuid(), 'TWITCH', $1, $2, 'CAMERA')", [`cam${tag}`, `Cam${tag}`]);
    await scouting.search(true);
    const rows = await sql("SELECT external_id, author_name, author_url, rank_hint, shortlisted_on, status FROM scout_candidates WHERE external_id LIKE $1", [`test-${tag}-%`]);
    const ids = rows.map((r) => r.external_id.replace(`test-${tag}-`, "")).sort();
    // Gardés : rang dans le titre, pas de caméra annoncée, durée 5 à 60 s, au moins 30 vues, langue fr/en, vidéo Reddit hors contenu adulte
    const named = ["a", "b", "c", "r1", "sansrang", "cam", "court", "peu", "de", "texte", "adulte", "r2", "partenaire", "star", "exclu"];
    assert.deepEqual(ids.filter((i) => named.includes(i)).sort(), ["a", "b", "c", "r1"]);
    const a = rows.find((r) => r.external_id.endsWith("-a"));
    assert.equal(a.author_name, "StreamerFR");
    assert.equal(a.author_url, "https://www.twitch.tv/streamerfr");
    assert.equal(a.rank_hint, "Diamond");
    // Sélection du jour : au plus 2 par jeu (LoL : 3 trouvés, les mieux classés d'abord)
    const lolPicked = rows.filter((r) => ["a", "b", "c"].some((k) => r.external_id.endsWith(`-${k}`)) && r.shortlisted_on);
    assert.ok(lolPicked.length <= 2);
    assert.ok(lolPicked.some((r) => r.external_id.endsWith("-a")));

    // Passage suivant : rien en double
    await scouting.search(true);
    const [{ n }] = await sql("SELECT count(*)::int AS n FROM scout_candidates WHERE external_id LIKE $1", [`test-${tag}-%`]);
    assert.equal(n, rows.length);
    assert.ok(calls.includes("api.twitch.tv/helix/users"));
    assert.ok(calls.includes("api.twitch.tv/helix/channels/followers"));

    // Source en panne : passage terminé, erreur notée
    sources.fetch = async () => new Response("", { status: 503 });
    const r = await scouting.search(true);
    assert.match(r.errors, /Twitch|Reddit/);
  } finally {
    await app.close();
  }
});
