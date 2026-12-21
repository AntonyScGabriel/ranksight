// Streamers partenaires : connexion du compte Twitch d'envoi, message privé unique aux streamers qui ont plusieurs clips
// repérés, page du lien (connexion Twitch du streamer, mauvais compte refusé), accord : clips choisis téléchargés par
// l'API officielle de Twitch, en attente de validation, crédités ; refus. Faux serveurs Twitch : aucune requête réelle.
/* global process, URL, URLSearchParams, Response, Headers, Buffer, fetch */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { API, cleanup, newUser, sql } from "./lib.mjs";

process.env.TWITCH_CLIENT_ID = process.env.TWITCH_CLIENT_ID || "client-test";
process.env.TWITCH_CLIENT_SECRET = process.env.TWITCH_CLIENT_SECRET || "secret-test";
process.env.SCOUTING_PARTNER_PER_DAY = "40";
process.env.SCOUTING_PARTNER_MIN_CLIPS = "2";

const tag = randomBytes(3).toString("hex");
const login = `ps${tag}`;
const lone = `pl${tag}`;
const bid = `77${parseInt(tag, 16)}`;
let admin;
let lol;
let app;
let partners;
let redis;
const whispers = [];

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Faux Twitch : jetons, comptes, messages privés, adresses de téléchargement et fichiers */
async function fakeTwitch(input, init = {}) {
  const url = new URL(String(input));
  const auth = new Headers(init.headers).get("Authorization") ?? "";
  if (url.host === "id.twitch.tv" && url.pathname === "/oauth2/token") {
    const p = new URLSearchParams(String(init.body));
    if (p.get("grant_type") === "client_credentials") return json({ access_token: "app", expires_in: 3600 });
    const tokens = { "sender-code": "sender-at", "partner-code": "partner-at", "wrong-code": "other-at" };
    const t = tokens[p.get("code")];
    return t ? json({ access_token: t, refresh_token: `${t}-r`, expires_in: 3600 }) : json({ message: "bad code" }, 400);
  }
  if (url.host === "id.twitch.tv" && url.pathname === "/oauth2/revoke") return new Response(null, { status: 200 });
  if (url.host === "api.twitch.tv" && url.pathname === "/helix/users") {
    const logins = url.searchParams.getAll("login");
    if (logins.length) return json({ data: logins.map((l) => ({ id: l === login ? bid : `${l}-id`, login: l, display_name: l === login ? "PetitStreamer" : l })) });
    const me = { "Bearer sender-at": { id: "9000", login: "equipe" }, "Bearer partner-at": { id: bid, login }, "Bearer other-at": { id: "1", login: "autre" } }[auth];
    return me ? json({ data: [{ ...me, display_name: me.login }] }) : json({ data: [] }, 401);
  }
  if (url.host === "api.twitch.tv" && url.pathname === "/helix/whispers") {
    assert.equal(auth, "Bearer sender-at");
    whispers.push({ to: url.searchParams.get("to_user_id"), from: url.searchParams.get("from_user_id"), message: JSON.parse(String(init.body)).message });
    return new Response(null, { status: 204 });
  }
  if (url.host === "api.twitch.tv" && url.pathname === "/helix/clips/downloads") {
    assert.equal(auth, "Bearer partner-at");
    assert.equal(url.searchParams.get("broadcaster_id"), bid);
    return json({ data: url.searchParams.getAll("clip_id").map((id) => ({ clip_id: id, landscape_download_url: `https://cdn.test/${id}.mp4`, portrait_download_url: null })) });
  }
  if (url.host === "cdn.test") return new Response(Buffer.from("faux fichier mp4"), { status: 200, headers: { "Content-Length": "16" } });
  return new Response("introuvable", { status: 404 });
}

const stateOf = (u) => new URL(u).searchParams.get("state");

before(async () => {
  [lol] = await sql("SELECT g.id, r.id AS rank_id, r.tier FROM games g JOIN ranks r ON r.game_id = g.id WHERE g.slug = 'lol' ORDER BY r.\"order\" LIMIT 1");
  admin = await newUser("pa");
  await sql("UPDATE users SET role = 'ADMIN' WHERE id = $1", [admin.id]);
  for (const [author, k, views] of [[login, "a", 300], [login, "b", 200], [login, "c", 100], [lone, "d", 900]]) {
    await sql(
      `INSERT INTO scout_candidates (id, source, external_id, game_id, url, title, author_name, author_url, author_key, language, duration_sec, views, published_at, score, rank_hint, updated_at)
       VALUES (gen_random_uuid(), 'TWITCH', $1, $2, $3, $4, $5, $6, $5, 'fr', 25, $7, now(), 1, $8, now())`,
      [`tw-${tag}-${k}`, lol.id, `https://clips.twitch.tv/tw-${tag}-${k}`, `Clip ${lol.tier} ${k}`, author, `https://www.twitch.tv/${author}`, views, lol.tier],
    );
  }
  const { NestFactory } = await import("@nestjs/core");
  const { AppModule } = await import("../../dist/app.module.js");
  app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  const { PartnersService } = await import("../../dist/modules/partners/partners.module.js");
  const { REDIS } = await import("../../dist/redis/redis.module.js");
  partners = app.get(PartnersService);
  redis = app.get(REDIS);
  partners.fetch = fakeTwitch;
  await redis.del(`partners:sent:${new Date().toISOString().slice(0, 10)}`);
  await sql("DELETE FROM app_secrets WHERE key = 'twitch_sender'");
});

after(async () => {
  await app?.close();
  await sql("DELETE FROM app_secrets WHERE key = 'twitch_sender'");
  await sql("DELETE FROM scout_partner_invites WHERE login IN ($1, $2)", [login, lone]);
  await sql("DELETE FROM scout_candidates WHERE external_id LIKE $1", [`tw-${tag}-%`]);
  await sql("DELETE FROM clips WHERE uploader_id = $1", [admin.id]);
  await cleanup();
});

test("compte d'envoi : connexion Twitch (jetons chiffrés), un seul message par streamer qui a plusieurs clips, en français", async () => {
  await assert.rejects(partners.sendInvites(admin.id), /Connecte d'abord/);
  const { url } = await partners.connectSender(admin.id);
  assert.match(url, /scope=user%3Amanage%3Awhispers/);
  assert.match(await partners.callback("sender-code", stateOf(url), undefined), /\/scouting\?twitch=ok$/);
  const [secret] = await sql("SELECT value FROM app_secrets WHERE key = 'twitch_sender'");
  assert.ok(secret && !secret.value.includes("sender-at"), "jeton chiffré en base");
  const ov = await partners.overview();
  assert.equal(ov.sender.connected, true);
  assert.equal(ov.sender.login, "equipe");

  const r = await partners.sendInvites(admin.id);
  assert.ok(r.sent >= 1);
  const mine = whispers.filter((w) => w.to === bid);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].from, "9000");
  assert.match(mine[0].message, /3 de tes clips League of Legends/);
  assert.ok(mine[0].message.length <= 500);
  assert.ok(!whispers.some((w) => w.to === `${lone}-id`), "un seul clip : pas de message");
  const [invite] = await sql("SELECT status, invite_code, clip_count, display_name FROM scout_partner_invites WHERE login = $1", [login]);
  assert.equal(invite.status, "SENT");
  assert.equal(invite.clip_count, 3);
  assert.equal(invite.display_name, "PetitStreamer");
  assert.ok(mine[0].message.includes(`/partenaire/${invite.invite_code}`));
  const statuses = await sql("SELECT DISTINCT status FROM scout_candidates WHERE author_key = $1", [login]);
  assert.deepEqual(statuses.map((s) => s.status), ["CONTACTED"]);

  // Jamais relancé
  await partners.sendInvites(admin.id);
  assert.equal(whispers.filter((w) => w.to === bid).length, 1);
});

test("accord du streamer : mauvais compte refusé, clips choisis téléchargés, en attente de validation, crédités", async () => {
  const [invite] = await sql("SELECT invite_code FROM scout_partner_invites WHERE login = $1", [login]);
  const code = invite.invite_code;
  const page = await fetch(`${API}/partners/${code}`).then((r) => r.json());
  assert.equal(page.streamer.name, "PetitStreamer");
  assert.equal(page.clips.length, 3);
  assert.equal(page.clips[0].rankHint, lol.tier);

  const wrong = await partners.partnerAuthUrl(code);
  assert.match(wrong, /scope=channel%3Amanage%3Aclips/);
  assert.match(await partners.callback("wrong-code", stateOf(wrong), undefined), /erreur=compte$/);
  const redirect = await partners.callback("partner-code", stateOf(await partners.partnerAuthUrl(code)), undefined);
  const session = new URL(redirect).searchParams.get("session");
  assert.ok(redirect.includes(`/partenaire/${code}?session=`) && session);

  const chosen = page.clips.slice(0, 2).map((c) => c.id);
  const res = await partners.accept(code, { session, clipIds: chosen, acceptTerms: true });
  assert.deepEqual(res, { imported: 2, failed: 0 });
  const clips = await sql(
    `SELECT c.status, c.credit_name, c.credit_url, c.creator_consent, c.rank_id, c.storage_key FROM clips c JOIN scout_candidates s ON s.clip_id = c.id WHERE s.id = ANY($1::uuid[])`,
    [chosen],
  );
  assert.equal(clips.length, 2);
  for (const c of clips) {
    assert.equal(c.status, "PENDING_REVIEW");
    assert.equal(c.credit_name, "PetitStreamer");
    assert.equal(c.credit_url, `https://www.twitch.tv/${login}`);
    assert.equal(c.creator_consent, true);
    assert.equal(c.rank_id, lol.rank_id);
    assert.match(c.storage_key, /^raw\/.+\.mp4$/);
  }
  const [after1] = await sql("SELECT status, imported_clips FROM scout_partner_invites WHERE login = $1", [login]);
  assert.deepEqual(after1, { status: "ACCEPTED", imported_clips: 2 });
  await assert.rejects(partners.accept(code, { session, clipIds: chosen, acceptTerms: true }), /Session expirée/);
  const again = await fetch(`${API}/partners/${code}`).then((r) => r.json());
  assert.equal(again.clips.length, 1, "le clip non choisi reste proposé");
  assert.equal(again.status, "ACCEPTED");
});

test("refus du streamer : rien n'est utilisé ; lien inconnu refusé", async () => {
  await sql(
    `INSERT INTO scout_partner_invites (id, broadcaster_id, login, display_name, language, invite_code, status, clip_count, sent_at, updated_at)
     VALUES (gen_random_uuid(), $1, $2, $2, 'fr', $3, 'SENT', 1, now(), now())`,
    [`${lone}-id`, lone, `${"x".repeat(26)}${tag}`],
  );
  const declined = await fetch(`${API}/partners/${"x".repeat(26)}${tag}/decline`, { method: "POST" });
  assert.equal(declined.status, 204);
  const [inv] = await sql("SELECT status FROM scout_partner_invites WHERE login = $1", [lone]);
  assert.equal(inv.status, "DECLINED");
  const [cand] = await sql("SELECT status FROM scout_candidates WHERE author_key = $1", [lone]);
  assert.equal(cand.status, "DECLINED");
  assert.equal((await fetch(`${API}/partners/${"y".repeat(32)}`)).status, 404);
});
