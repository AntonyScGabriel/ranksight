// Accord de promotion enregistré par un administrateur à partir de l'accord écrit d'un joueur : réservé au fondateur et
// aux administrateurs (jamais un modérateur), preuve obligatoire et vérifiée, trace d'audit, joueur informé, retrait
// toujours possible par le joueur, invalidation par l'administration, export distinguant l'origine de l'accord.
// L'API testée doit tourner avec PROMO_CONSENT_ENABLED=true (CI).
/* global fetch, crypto, Buffer */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, test } from "node:test";
import { API, cleanup, newUser, sql } from "./lib.mjs";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("preuve de test : message du joueur")]);
const clips = [];
const users = [];
let admin;
let moderator;
let player;
let tokenId;
let token;
let game;

const promo = async (path) => {
  const res = await fetch(API + path, { headers: { Authorization: `Bearer ${token}`, "X-Forwarded-For": "10.98.0.1" } });
  return { status: res.status, body: await res.json().catch(() => null) };
};

async function insertClip(uploaderId, { source = "COMMUNITY", consent = false } = {}) {
  const [c] = await sql(
    `INSERT INTO clips (id, game_id, rank_id, uploader_id, source, status, storage_key, duration_sec, creator_consent, difficulty,
       reviewed_at, promo_consent_at, created_at, updated_at)
     VALUES (gen_random_uuid(), $1, $2, $3, $4::"ClipSource", 'APPROVED', $5, 20, true, 2, now(), CASE WHEN $6::boolean THEN now() END, now(), now())
     RETURNING id`,
    [game.id, game.rankId, uploaderId, source, `clips/promo-admin-${crypto.randomUUID()}.mp4`, consent],
  );
  clips.push(c.id);
  return c.id;
}

const body = (clipId, overrides = {}) => ({
  clipId,
  agreedAt: new Date(Date.now() - 86_400_000).toISOString(),
  proofNote: "Message privé du joueur : « oui tu peux utiliser mon clip »",
  proof: { name: "capture.png", contentType: "image/png", base64: PNG.toString("base64") },
  confirm: true,
  ...overrides,
});

before(async () => {
  const [g] = await sql("SELECT g.id, r.id AS rank_id FROM games g JOIN ranks r ON r.game_id = g.id WHERE g.is_active ORDER BY g.sort_order, r.\"order\" LIMIT 1");
  game = { id: g.id, rankId: g.rank_id };
  admin = await newUser("ad");
  moderator = await newUser("mo");
  player = await newUser("pl");
  users.push(admin.id, moderator.id, player.id);
  await sql("UPDATE users SET role = 'ADMIN' WHERE id = $1", [admin.id]);
  await sql("UPDATE users SET role = 'MODERATOR' WHERE id = $1", [moderator.id]);
  // Jeton de service créé directement en base (seule l'empreinte est stockée)
  token = `rsk_${crypto.randomUUID().replace(/-/g, "")}test`;
  const [t] = await sql(
    "INSERT INTO service_tokens (id, name, token_hash, prefix, scopes) VALUES (gen_random_uuid(), 'Toon Pilot (test admin)', $1, $2, ARRAY['promo:read']) RETURNING id",
    [createHash("sha256").update(token).digest("hex"), token.slice(0, 10)],
  );
  tokenId = t.id;
});

after(async () => {
  await sql("UPDATE users SET role = 'USER' WHERE id = ANY($1::uuid[])", [users]);
  await sql("DELETE FROM promo_consent_proofs WHERE event_id IN (SELECT id FROM promo_consent_events WHERE clip_id = ANY($1::uuid[]))", [clips]);
  await sql("DELETE FROM promo_consent_events WHERE clip_id = ANY($1::uuid[])", [clips]);
  await sql("DELETE FROM promo_access_logs WHERE token_id = $1", [tokenId]);
  await sql("DELETE FROM service_tokens WHERE id = $1", [tokenId]);
  await sql("DELETE FROM clips WHERE id = ANY($1::uuid[])", [clips]);
  await cleanup();
});

test("réservé au fondateur et aux administrateurs : un modérateur ou un joueur ne peut rien enregistrer", async () => {
  const id = await insertClip(player.id);
  assert.equal((await moderator.s.post("/admin/promo/consents", body(id))).status, 403);
  assert.equal((await player.s.post("/admin/promo/consents", body(id))).status, 403);
  assert.equal((await moderator.s.get(`/admin/promo/players/${player.id}/clips`)).status, 403);
  const [row] = await sql("SELECT promo_consent_at FROM clips WHERE id = $1", [id]);
  assert.equal(row.promo_consent_at, null);
});

test("preuve, confirmation et clip valides obligatoires", async () => {
  const id = await insertClip(player.id);
  const staffClip = await insertClip(admin.id, { source: "ADMIN" });
  const already = await insertClip(player.id, { consent: true });
  const own = await insertClip(admin.id);
  const cases = [
    [body(id, { confirm: false }), 400],
    [body(id, { proof: { name: "faux.png", contentType: "image/png", base64: Buffer.from("pas une image").toString("base64") } }), 400],
    [body(id, { proof: { name: "x.exe", contentType: "application/x-msdownload", base64: PNG.toString("base64") } }), 400],
    [body(id, { agreedAt: new Date(Date.now() + 7 * 86_400_000).toISOString() }), 400],
    [body(id, { proofNote: "ok" }), 400],
    [body(staffClip), 400],
    [body(already), 409],
    [body(own), 400],
  ];
  for (const [payload, expected] of cases) {
    const r = await admin.s.post("/admin/promo/consents", payload);
    assert.equal(r.status, expected, JSON.stringify(r.body));
  }
  const [row] = await sql("SELECT promo_consent_at FROM clips WHERE id = $1", [id]);
  assert.equal(row.promo_consent_at, null);
});

test("accord enregistré : tracé, prouvé, distinct d'un accord coché, utilisable seulement après vérification", async () => {
  const id = await insertClip(player.id);
  const listed = await admin.s.get(`/admin/promo/players/${player.id}/clips`);
  assert.ok(listed.body.some((c) => c.id === id && !c.consent));
  const r = await admin.s.post("/admin/promo/consents", body(id));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.consent, true);
  const grant = r.body.consentEvents.at(-1);
  assert.equal(grant.source, "ADMIN_RECORDED");
  assert.equal(grant.byOwner, false);
  assert.equal(grant.hasProof, true);
  assert.equal(grant.termsVersion, "promo-2026-12");
  assert.ok(grant.agreedAt && grant.recordedBy);

  const [event] = await sql("SELECT actor_id, source, agreed_at, proof_note FROM promo_consent_events WHERE clip_id = $1", [id]);
  assert.equal(event.actor_id, admin.id);
  const [proof] = await sql("SELECT sha256, size FROM promo_consent_proofs WHERE event_id = $1", [grant.id]);
  assert.equal(proof.sha256, createHash("sha256").update(PNG).digest("hex"));
  const [audit] = await sql("SELECT actor_id, target_user_id, metadata FROM audit_logs WHERE action = 'clip.promo_consent_recorded' AND entity_id = $1", [id]);
  assert.equal(audit.actor_id, admin.id);
  assert.equal(audit.target_user_id, player.id);

  const file = await fetch(`${API}/admin/promo/proofs/${grant.id}`, { headers: { cookie: `rs_access=${admin.s.token()}`, "X-Forwarded-For": "10.98.0.2" } });
  assert.equal(file.status, 200);
  assert.ok(Buffer.from(await file.arrayBuffer()).equals(PNG));
  const denied = await fetch(`${API}/admin/promo/proofs/${grant.id}`, { headers: { cookie: `rs_access=${moderator.s.token()}`, "X-Forwarded-For": "10.98.0.3" } });
  assert.equal(denied.status, 403);

  const mine = await player.s.get("/clips/mine");
  assert.equal(mine.body.find((c) => c.id === id).promoConsentSource, "ADMIN_RECORDED");

  assert.equal((await promo(`/promo/clips/${id}`)).status, 404, "pas encore vérifié par la modération");
  await moderator.s.post(`/admin/clips/${id}/promo-review`, { decision: "APPROVED" });
  const exported = await promo(`/promo/clips/${id}`);
  assert.equal(exported.status, 200);
  assert.equal(exported.body.consent.source, "ADMIN_RECORDED");
  assert.ok(!JSON.stringify(exported.body).includes("preuve de test"), "la preuve n'est jamais transmise");
});

test("le joueur peut retirer un accord enregistré ; l'administration peut l'invalider", async () => {
  const withdrawn = await insertClip(player.id);
  const invalidated = await insertClip(player.id);
  for (const id of [withdrawn, invalidated]) {
    assert.equal((await admin.s.post("/admin/promo/consents", body(id))).status, 201);
    await moderator.s.post(`/admin/clips/${id}/promo-review`, { decision: "APPROVED" });
  }
  const r = await player.s.post(`/clips/mine/${withdrawn}/promo-consent`, { consent: false });
  assert.equal(r.body.promoConsent, false);
  assert.equal((await promo(`/promo/clips/${withdrawn}`)).status, 404);
  const [w] = await sql("SELECT action, actor_id FROM promo_consent_events WHERE clip_id = $1 ORDER BY created_at DESC LIMIT 1", [withdrawn]);
  assert.deepEqual([w.action, w.actor_id], ["WITHDRAW", player.id]);

  assert.equal((await moderator.s.post(`/admin/clips/${invalidated}/promo-consent/invalidate`, { reason: "preuve insuffisante" })).status, 403);
  const inv = await admin.s.post(`/admin/clips/${invalidated}/promo-consent/invalidate`, { reason: "preuve insuffisante" });
  assert.equal(inv.status, 200);
  assert.equal(inv.body.consent, false);
  assert.equal((await promo(`/promo/clips/${invalidated}`)).status, 404);
  const [e] = await sql("SELECT action, reason FROM promo_consent_events WHERE clip_id = $1 ORDER BY created_at DESC LIMIT 1", [invalidated]);
  assert.equal(e.action, "WITHDRAW");
  assert.match(e.reason, /invalidé/);
});
