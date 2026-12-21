// Nouveaux joueurs : essai sans compte (défis de la veille, jamais ceux d'aujourd'hui, rien d'enregistré) et parrainage
// (lien relié dans les jours qui suivent l'inscription, une seule fois, jamais soi-même ; récompense en jours de VIP quand
// le filleul a confirmé son adresse et donné assez de réponses ; une seule récompense ; limite du parrain sur 30 jours).
/* global process, fetch */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { API, cleanup, newUser, sql } from "./lib.mjs";

// Réglages lus une seule fois par l'API : fixés avant de créer le contexte Nest des tests
process.env.REFERRAL_VIP_DAYS = "7";
process.env.REFERRAL_FRIEND_VIP_DAYS = "3";
process.env.REFERRAL_MAX_PER_MONTH = "1";

let game;
let ranks;
const clipIds = [];
let uploader;
let app;
let referrals;

const anon = async (path, body) => {
  const res = await fetch(`${API}${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  return { status: res.status, body: await res.json().catch(() => null) };
};

/** Jour UTC décalé de n jours (AAAA-MM-JJ) */
const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function clip(rankId) {
  const [row] = await sql(
    `INSERT INTO clips (id, game_id, rank_id, uploader_id, source, status, storage_key, duration_sec, processed_at, updated_at)
     VALUES (gen_random_uuid(), $1, $2, $3, 'ADMIN', 'APPROVED', 'raw/test-essai-' || gen_random_uuid() || '.mp4', 20, now(), now()) RETURNING id`,
    [game.id, rankId, uploader.id],
  );
  clipIds.push(row.id);
  return row.id;
}

before(async () => {
  [game] = await sql("SELECT id, slug FROM games WHERE slug = 'cs2'");
  ranks = await sql(`SELECT id, "order" FROM ranks WHERE game_id = $1 ORDER BY "order"`, [game.id]);
  uploader = await newUser("eu");
  const { NestFactory } = await import("@nestjs/core");
  const { AppModule } = await import("../../dist/app.module.js");
  app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  const { ReferralsService } = await import("../../dist/modules/referrals/referrals.module.js");
  referrals = app.get(ReferralsService);
});

after(async () => {
  await app?.close();
  await sql("DELETE FROM daily_challenges WHERE clip_id = ANY($1::uuid[])", [clipIds]);
  await sql("DELETE FROM clips WHERE id = ANY($1::uuid[])", [clipIds]);
  await cleanup();
});

test("essai sans compte : défis de la veille seulement, jamais un clip prévu aujourd'hui, réponse sans rien enregistrer", async () => {
  // Défis d'un jour très ancien et d'un jour passé plus récent : seul le plus récent est proposé
  const old = await clip(ranks[0].id);
  const a = await clip(ranks[2].id);
  const b = await clip(ranks[4].id);
  const reused = await clip(ranks[1].id);
  // Base de test : ces jours-là, seuls les défis de ce test pour ce jeu (anciens défis et leurs réponses retirés)
  const dates = [day(-400), day(-1), day(0)];
  await sql("DELETE FROM guesses WHERE daily_challenge_id IN (SELECT id FROM daily_challenges WHERE game_id = $1 AND date = ANY($2::date[]))", [game.id, dates]);
  await sql("DELETE FROM daily_challenges WHERE game_id = $1 AND date = ANY($2::date[])", [game.id, dates]);
  const add = (date, slot, clipId) => sql("INSERT INTO daily_challenges (id, date, game_id, slot, clip_id) VALUES (gen_random_uuid(), $1::date, $2, $3, $4)", [date, game.id, slot, clipId]);
  await add(day(-400), 1, old);
  await add(day(-1), 1, a);
  await add(day(-1), 2, b);
  await add(day(-1), 3, reused);
  // Ce clip repasse en défi aujourd'hui : sa réponse ne doit pas fuir
  await add(day(0), 1, reused);

  const o = await anon(`/try/${game.slug}`);
  assert.equal(o.status, 200, JSON.stringify(o.body));
  assert.equal(o.body.date, day(-1));
  assert.deepEqual(o.body.clips.map((c) => c.id), [a, b]);
  assert.ok(o.body.clips.every((c) => !("playToken" in c) && !("rankId" in c) && c.ranks.length === ranks.length && c.videoUrl));

  const r = await anon("/try/answer", { clipId: a, rankId: ranks[3].id });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.correctRank.id, ranks[2].id);
  assert.equal(r.body.distance, 1);
  assert.equal(r.body.score, 20);
  // Clip d'aujourd'hui, clip ancien hors essai, rang d'un autre jeu : refusés
  assert.equal((await anon("/try/answer", { clipId: reused, rankId: ranks[0].id })).status, 404);
  const [other] = await sql("SELECT r.id FROM ranks r JOIN games g ON g.id = r.game_id WHERE g.slug = 'lol' LIMIT 1");
  assert.equal((await anon("/try/answer", { clipId: b, rankId: other.id })).status, 400);
  assert.equal((await anon("/try/inconnu")).status, 400);
  // Rien n'est enregistré
  const [{ n }] = await sql("SELECT count(*)::int AS n FROM guesses WHERE clip_id = ANY($1::uuid[])", [[a, b]]);
  assert.equal(n, 0);
});

test("parrainage : lien relié une seule fois, ni soi-même ni en boucle, code introuvable refusé", async () => {
  const parrain = await newUser("pp");
  const filleul = await newUser("pf");
  const info = await anon(`/referrals/code/${parrain.pseudo.toUpperCase()}`);
  assert.equal(info.status, 200);
  assert.equal(info.body.displayName, parrain.pseudo);
  assert.equal((await anon("/referrals/code/introuvable-xyz")).status, 404);

  assert.equal((await filleul.s.post("/referrals/me/referrer", { code: filleul.pseudo })).status, 400);
  assert.equal((await filleul.s.post("/referrals/me/referrer", { code: "introuvable-xyz" })).status, 404);
  const ok = await filleul.s.post("/referrals/me/referrer", { code: parrain.pseudo });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.referredBy, parrain.pseudo);
  assert.equal((await filleul.s.post("/referrals/me/referrer", { code: parrain.pseudo })).status, 409);
  // Le parrain ne peut pas devenir le filleul de son filleul
  assert.equal((await parrain.s.post("/referrals/me/referrer", { code: filleul.pseudo })).status, 400);

  // Inscription trop ancienne : plus de parrainage possible
  const ancien = await newUser("pa");
  await sql("UPDATE users SET created_at = now() - interval '30 days' WHERE id = $1", [ancien.id]);
  assert.equal((await ancien.s.post("/referrals/me/referrer", { code: parrain.pseudo })).status, 400);

  const summary = await parrain.s.get("/referrals/me");
  assert.equal(summary.status, 200);
  assert.equal(summary.body.invited, 1);
  assert.equal(summary.body.pending, 1);
  assert.equal(summary.body.vipDays, 7);
  assert.equal((await filleul.s.get("/referrals/me")).body.referredBy, parrain.pseudo);
});

test("parrainage : récompense quand le filleul a confirmé son adresse et assez joué, une seule fois, limite du parrain", async () => {
  const parrain = await newUser("rp");
  const f1 = await newUser("r1");
  const f2 = await newUser("r2");
  for (const f of [f1, f2]) assert.equal((await f.s.post("/referrals/me/referrer", { code: parrain.pseudo })).status, 200);
  const vipUntil = async (id) => (await sql("SELECT current_period_end FROM subscriptions WHERE user_id = $1 AND status = 'ACTIVE'", [id]))[0]?.current_period_end ?? null;

  // Pas assez de réponses : rien
  await sql("UPDATE users SET total_guesses = 3 WHERE id = ANY($1::uuid[])", [[f1.id, f2.id]]);
  await referrals.rewardQualified();
  assert.equal(await vipUntil(f1.id), null);

  // Adresse non confirmée : rien
  await sql("UPDATE users SET total_guesses = 12, email_verified_at = NULL WHERE id = $1", [f1.id]);
  await referrals.rewardQualified();
  assert.equal(await vipUntil(f1.id), null);

  // Conditions remplies : 3 jours pour le filleul, 7 pour le parrain, ligne d'achat à 0 €
  await sql("UPDATE users SET email_verified_at = now() WHERE id = $1", [f1.id]);
  await referrals.rewardQualified();
  const days = (d) => Math.round((new Date(d).getTime() - Date.now()) / 86_400_000);
  assert.equal(days(await vipUntil(f1.id)), 3);
  assert.equal(days(await vipUntil(parrain.id)), 7);
  const [p] = await sql("SELECT product, amount_cents, days FROM purchases WHERE user_id = $1", [parrain.id]);
  assert.deepEqual([p.product, p.amount_cents, p.days], ["referral", 0, 7]);

  // Une seule récompense par filleul
  await referrals.rewardQualified();
  assert.equal(days(await vipUntil(f1.id)), 3);

  // Limite du parrain (1 par 30 jours dans ce test) : le second filleul est récompensé, pas le parrain
  await sql("UPDATE users SET total_guesses = 10 WHERE id = $1", [f2.id]);
  await referrals.rewardQualified();
  assert.equal(days(await vipUntil(f2.id)), 3);
  assert.equal(days(await vipUntil(parrain.id)), 7);
  const s = (await parrain.s.get("/referrals/me")).body;
  assert.equal(s.rewarded, 2);
  assert.equal(s.rewardedLast30Days, 2);
});
