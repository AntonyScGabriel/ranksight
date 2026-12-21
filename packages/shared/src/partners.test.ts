import assert from "node:assert/strict";
import { test } from "node:test";
import { PARTNER_WHISPER_MAX, PartnerAcceptInput, partnerMessage } from "./partners.js";

test("message au streamer : français pour une chaîne francophone, anglais sinon, 500 caractères au plus, lien inclus", () => {
  const url = "https://ranksight.fr/partenaire/abcdefghijklmnopqrstuvwxyz012345";
  const fr = partnerMessage({ name: "PetitStreamer", clipCount: 4, games: ["Valorant"], url, language: "fr" });
  assert.equal(fr.lang, "fr");
  assert.ok(fr.text.includes(url) && fr.text.includes("4 de tes clips Valorant") && /rien n'est utilisé/.test(fr.text));
  assert.ok(fr.text.length <= PARTNER_WHISPER_MAX);
  const en = partnerMessage({ name: "A".repeat(25), clipCount: 12, games: ["League of Legends", "Counter-Strike 2", "Valorant"], url, language: null });
  assert.equal(en.lang, "en");
  assert.ok(en.text.includes(url) && en.text.length <= PARTNER_WHISPER_MAX);
  assert.ok(!en.text.includes("Valorant"), "deux jeux au plus");
});

test("accord : au moins un clip, conditions acceptées, session valide", () => {
  const session = "s".repeat(32);
  const id = "0193c1a0-0000-7000-8000-000000000000";
  assert.ok(PartnerAcceptInput.safeParse({ session, clipIds: [id], acceptTerms: true }).success);
  assert.equal(PartnerAcceptInput.safeParse({ session, clipIds: [], acceptTerms: true }).success, false);
  assert.equal(PartnerAcceptInput.safeParse({ session, clipIds: [id], acceptTerms: false }).success, false);
  assert.equal(PartnerAcceptInput.safeParse({ session: "court", clipIds: [id], acceptTerms: true }).success, false);
});
