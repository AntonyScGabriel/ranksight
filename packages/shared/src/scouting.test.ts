import assert from "node:assert/strict";
import { test } from "node:test";
import { fromReddit, fromTwitch, keepFound, mentionsCamera, rankHint, tooKnown, redditComposeUrl, scoutMessage, scoutScore, type RedditPost, type TwitchClip } from "./scouting.js";

const twitch: TwitchClip = {
  id: "BraveClipSlug-abc", url: "https://clips.twitch.tv/BraveClipSlug-abc", broadcaster_id: "42", broadcaster_name: "StreamerFR",
  creator_name: "UnSpectateur", game_id: "21779", language: "fr", title: " Pentakill en Diamond 2 ", view_count: 340,
  created_at: "2026-12-13T10:00:00Z", thumbnail_url: "https://clips-media-assets2.twitch.tv/x.jpg", duration: 28.5,
};

const reddit: RedditPost = {
  id: "1abcde", title: "Gold 3 player hits a flip reset", author: "rl_player", permalink: "/r/RocketLeague/comments/1abcde/gold_3/",
  score: 812, created_utc: 1765620000, is_video: true, thumbnail: "https://b.thumbs.redditmedia.com/t.jpg",
  media: { reddit_video: { duration: 21 } },
};

test("Twitch : l'auteur contacté est la chaîne filmée, pas le spectateur qui a créé le clip", () => {
  const f = fromTwitch(twitch, new Map([["42", "streamerfr"]]));
  assert.equal(f.authorName, "StreamerFR");
  assert.equal(f.authorUrl, "https://www.twitch.tv/streamerfr");
  assert.equal(f.title, "Pentakill en Diamond 2");
  assert.equal(f.durationSec, 28.5);
  assert.equal(f.views, 340);
  assert.equal(f.publishedAt.toISOString(), "2026-12-13T10:00:00.000Z");
});

test("Reddit : seules les vidéos hébergées par Reddit, sans contenu adulte ni post supprimé", () => {
  const f = fromReddit(reddit);
  assert.ok(f);
  assert.equal(f.url, "https://www.reddit.com/r/RocketLeague/comments/1abcde/gold_3/");
  assert.equal(f.authorUrl, "https://www.reddit.com/user/rl_player");
  assert.equal(f.durationSec, 21);
  assert.equal(fromReddit({ ...reddit, is_video: false }), null);
  assert.equal(fromReddit({ ...reddit, over_18: true }), null);
  assert.equal(fromReddit({ ...reddit, author: "[deleted]" }), null);
  assert.equal(fromReddit({ ...reddit, removed_by_category: "moderator" }), null);
  assert.equal(fromReddit({ ...reddit, thumbnail: "self" })?.thumbnailUrl, null);
});

test("filtres : durée jouable (5 à 60 s), vues minimales, langue", () => {
  const f = fromTwitch(twitch, new Map());
  const filters = { minViews: 100, languages: ["fr", "en"] };
  assert.equal(keepFound(f, filters), true);
  assert.equal(keepFound({ ...f, durationSec: 3 }, filters), false);
  assert.equal(keepFound({ ...f, durationSec: 61 }, filters), false);
  assert.equal(keepFound({ ...f, durationSec: null }, filters), false);
  assert.equal(keepFound({ ...f, views: 99 }, filters), false);
  assert.equal(keepFound({ ...f, language: "de" }, filters), false);
  assert.equal(keepFound({ ...f, language: "de" }, { ...filters, languages: [] }), true);
  assert.equal(keepFound({ ...fromReddit(reddit)!, language: null }, filters), true);
});

test("rang cité dans le titre : mot entier, accents et casse ignorés, le plus long d'abord", () => {
  const tiers = ["Gold", "Diamond", "Grand Champion", "Champion", "Émeraude", "Iron"];
  assert.equal(rankHint("Pentakill en DIAMOND 2", tiers), "Diamond");
  assert.equal(rankHint("grand champion freestyle", tiers), "Grand Champion");
  assert.equal(rankHint("Je suis emeraude 4", tiers), "Émeraude");
  assert.equal(rankHint("Goldfish moment", tiers), null);
  assert.equal(rankHint("environment", tiers), null);
});

test("classement : popularité puis fraîcheur", () => {
  const now = new Date("2026-12-14T10:00:00Z");
  const f = fromTwitch(twitch, new Map());
  assert.ok(scoutScore({ ...f, views: 10_000 }, now) > scoutScore(f, now));
  assert.ok(scoutScore({ ...f, publishedAt: new Date("2026-12-01T00:00:00Z") }, now) < scoutScore(f, now));
});

test("caméra ou contenu hors partie annoncés dans le titre : écartés", () => {
  const filters = { minViews: 0, languages: [] };
  const f = fromTwitch(twitch, new Map());
  for (const title of ["Pentakill Diamond (facecam)", "ma CAM en Gold 2", "Streamer reacts to Iron gameplay", "Réaction à un Bronze", "webcam diamond", "IRL Gold"]) {
    assert.equal(mentionsCamera(title), true, title);
    assert.equal(keepFound({ ...f, title }, filters), false, title);
  }
  for (const title of ["Pentakill en Diamond 2", "Gold 3 flip reset", "Camille outplay Emerald", "Kamikaze Champion 1"]) {
    assert.equal(mentionsCamera(title), false, title);
  }
});

test("demande d'accord : langue de la chaîne, lien d'invitation, aucun usage sans envoi de l'auteur", () => {
  const base = { source: "TWITCH" as const, authorName: "StreamerFR", title: "Pentakill", url: twitch.url, gameName: "League of Legends", inviteUrl: "https://ranksight.fr/submit?invitation=x" };
  const fr = scoutMessage({ ...base, language: "fr" });
  assert.equal(fr.lang, "fr");
  assert.match(fr.body, /Salut StreamerFR/);
  assert.ok(fr.body.includes(base.inviteUrl));
  assert.ok(fr.body.includes(twitch.url));
  assert.match(fr.body, /je n'utilise pas ton clip/);
  assert.match(fr.body, /sans caméra/);
  const en = scoutMessage({ ...base, language: null });
  assert.equal(en.lang, "en");
  assert.match(en.body, /I won't use your clip/);
});

test("messagerie Reddit préremplie", () => {
  const url = new URL(redditComposeUrl("rl_player", "Your clip on RankSight?", "Hi & thanks\nline 2"));
  assert.equal(url.origin + url.pathname, "https://www.reddit.com/message/compose/");
  assert.equal(url.searchParams.get("to"), "rl_player");
  assert.equal(url.searchParams.get("message"), "Hi & thanks\nline 2");
});

test("créateurs connus : partenaires Twitch et chaînes au-delà du nombre d'abonnés maximum", () => {
  const f = fromTwitch(twitch, new Map([["42", "StreamerFR"]]), new Map([["42", "partner"]]));
  assert.equal(f.authorKey, "streamerfr");
  assert.equal(f.authorType, "partner");
  const opts = { excludePartners: true, maxFollowers: 50_000 };
  assert.equal(tooKnown(f, 100, opts), true);
  assert.equal(tooKnown(f, 100, { ...opts, excludePartners: false }), false);
  assert.equal(tooKnown({ authorType: "affiliate" }, 80_000, opts), true);
  assert.equal(tooKnown({ authorType: "affiliate" }, 12_000, opts), false);
  assert.equal(tooKnown({ authorType: "" }, null, opts), false);
  assert.equal(tooKnown({ authorType: "" }, 80_000, { ...opts, maxFollowers: 0 }), false);
  assert.equal(fromReddit(reddit)?.authorKey, "rl_player");
});
