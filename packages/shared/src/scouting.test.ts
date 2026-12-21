import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ScoutImportInput, asksForRank, fromReddit, fromTwitch, fromYouTube, isEpisode, isoDurationSec, keepFound, mentionsCamera, rankHint, rankHints, tooKnown,
  redditComposeUrl, youtubeVerdict,
  scoutMessage, scoutScore, type RedditPost, type TwitchClip, type YouTubeVideo,
} from "./scouting.js";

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

const youtube: YouTubeVideo = {
  id: "dQw4w9WgXcQ",
  snippet: {
    title: "Guess my rank 🤔 #valorant", channelId: "UCabcDEF123", channelTitle: "PetiteChaîne", publishedAt: "2026-12-18T10:00:00Z",
    liveBroadcastContent: "none", defaultAudioLanguage: "fr-FR", thumbnails: { medium: { url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg" } },
  },
  contentDetails: { duration: "PT48S" },
  statistics: { viewCount: "1520" },
  status: { embeddable: true, privacyStatus: "public", madeForKids: false },
};

test("YouTube : vidéo publique et intégrable → candidat, chaîne créditée, durée lue", () => {
  const f = fromYouTube(youtube)!;
  assert.equal(f.source, "YOUTUBE");
  assert.equal(f.url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(f.authorName, "PetiteChaîne");
  assert.equal(f.authorUrl, "https://www.youtube.com/channel/UCabcDEF123");
  assert.equal(f.authorKey, "UCabcDEF123");
  assert.equal(f.durationSec, 48);
  assert.equal(f.views, 1520);
  assert.equal(f.language, "fr-fr");
  // Non intégrable, privée, en direct ou pour enfants : écartée
  assert.equal(fromYouTube({ ...youtube, status: { ...youtube.status, embeddable: false } }), null);
  assert.equal(fromYouTube({ ...youtube, status: { ...youtube.status, privacyStatus: "unlisted" } }), null);
  assert.equal(fromYouTube({ ...youtube, status: { ...youtube.status, madeForKids: true } }), null);
  assert.equal(fromYouTube({ ...youtube, snippet: { ...youtube.snippet, liveBroadcastContent: "live" } }), null);
});

test("durée ISO 8601 de YouTube", () => {
  assert.equal(isoDurationSec("PT48S"), 48);
  assert.equal(isoDurationSec("PT1M5S"), 65);
  assert.equal(isoDurationSec("PT1H2M3S"), 3723);
  assert.equal(isoDurationSec("P0D"), 0);
  assert.equal(isoDurationSec("1:30"), null);
});

test("titre qui demande de deviner le rang (le rang n'y figure pas)", () => {
  for (const t of ["Guess my rank 🤔 #valorant", "GUESS MY ELO (lol)", "Devine mon rang sur Rocket League", "Quel est mon rang ?", "What rank am I? #cs2", "guess the rank: ranked clutch", "Adivina mi rango", "Qual é o meu elo?", "Guess The Elo #4"]) {
    assert.ok(asksForRank(t), t);
  }
  for (const t of ["Insane ace on Ascent", "Gold 3 flip reset", "My rank up to Diamond"]) assert.equal(asksForRank(t), false, t);
});

test("YouTube : vidéos courtes et épisodes jusqu'à 2 h gardés (passages d'une minute au plus), Twitch toujours limité à 1 minute", () => {
  const filters = { minViews: 30, languages: ["fr", "en"] };
  const f = fromYouTube({ ...youtube, contentDetails: { duration: "PT2M30S" } })!;
  assert.equal(keepFound(f, filters), true);
  assert.equal(isEpisode(f), false);
  const ep = fromYouTube({ ...youtube, contentDetails: { duration: "PT24M10S" } })!;
  assert.equal(keepFound(ep, filters), true);
  assert.equal(isEpisode(ep), true);
  assert.equal(keepFound(fromYouTube({ ...youtube, contentDetails: { duration: "PT2H30M" } })!, filters), false);
  assert.equal(keepFound({ ...fromTwitch(twitch, new Map()), durationSec: 90 }, filters), false);
});

test("YouTube : rangs cités dans la description, un nom inclus dans un plus long compté une fois", () => {
  const rl = ["Bronze", "Silver", "Gold", "Platinum", "Diamond", "Champion", "Grand Champion", "Supersonic Legend"];
  assert.deepEqual(rankHints("Road to Grand Champion !", rl), ["Grand Champion"]);
  assert.deepEqual(rankHints("#rocketleague #diamond #ranked", rl), ["Diamond"]);
  assert.deepEqual(rankHints("#gold #platinum #diamond", rl).sort(), ["Diamond", "Gold", "Platinum"]);
  assert.equal(rankHint("Champion 2 vs Grand Champion", rl), "Grand Champion");
});

test("YouTube : vidéo gardée si le titre demande le rang, ou si la description en cite un seul ; titre avec un rang écarté", () => {
  const tiers = ["Iron", "Silver", "Gold", "Diamond", "Radiant"];
  const base = { source: "YOUTUBE" as const, durationSec: 40 };
  assert.deepEqual(youtubeVerdict({ ...base, title: "Guess my rank 🤔", details: "" }, tiers), { keep: true, hint: null });
  assert.deepEqual(youtubeVerdict({ ...base, title: "Guess my rank 🤔", details: "I'm actually Silver 2" }, tiers), { keep: true, hint: "Silver" });
  assert.deepEqual(youtubeVerdict({ ...base, title: "Clean 1v3 on Ascent", details: "#valorant #diamond #clutch" }, tiers), { keep: true, hint: "Diamond" });
  assert.deepEqual(youtubeVerdict({ ...base, title: "Clean 1v3 on Ascent", details: "#iron #silver #gold #diamond #radiant" }, tiers), { keep: false, hint: null });
  assert.deepEqual(youtubeVerdict({ ...base, title: "Clean 1v3 on Ascent", details: "" }, tiers), { keep: false, hint: null });
  assert.equal(youtubeVerdict({ ...base, title: "Diamond 1v3 on Ascent", details: "#diamond" }, tiers).keep, false);
  // Épisode : rangs du titre permis (aucun clip désigné), mais il faut une émission « guess the rank »
  assert.deepEqual(youtubeVerdict({ ...base, durationSec: 1500, title: "Guess the rank #12 (Iron to Radiant)", details: "" }, tiers), { keep: true, hint: null });
  assert.equal(youtubeVerdict({ ...base, durationSec: 1500, title: "Iron to Radiant in one stream", details: "" }, tiers).keep, false);
});

test("ajout direct : passage de 5 s à 1 min", () => {
  const ok = ScoutImportInput.safeParse({ rankId: "0193c1a0-0000-7000-8000-000000000000", startSec: 12, durationSec: 30 });
  assert.ok(ok.success);
  assert.equal(ok.data.difficulty, 3);
  assert.equal(ScoutImportInput.safeParse({ rankId: "0193c1a0-0000-7000-8000-000000000000", startSec: 0, durationSec: 90 }).success, false);
  assert.equal(ScoutImportInput.safeParse({ rankId: "0193c1a0-0000-7000-8000-000000000000", startSec: 0, durationSec: 3 }).success, false);
});
