"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CLIP_DURATION_LABEL, CLIP_MAX_SEC, CLIP_MIN_SEC, GAME_NAMES, GAME_SLUGS, SCOUT_EXCLUDE_REASON_LABEL, SCOUT_SOURCE_LABEL, SCOUT_STATUSES, SCOUT_STATUS_LABEL,
  clipEmbedUrl, formatClipClock, parseClipClock, parseClipLink,
  PARTNER_STATUS_LABEL, type PartnerOverviewDto,
  type GameDto, type ScoutCandidateDto, type ScoutExcludeReason, type ScoutExcludedAuthorDto, type ScoutMessageDto, type ScoutOverviewDto, type ScoutStatus,
} from "@ranksight/shared";
import { API, adminFetch } from "@/lib/api";

const fmt = (d: string) => new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/**
 * Recherche de clips sur Twitch, Reddit et YouTube (API officielles). Chaque jour, une courte sélection par jeu.
 * Twitch / Reddit : demande d'accord prête à envoyer à l'auteur, avec un lien d'invitation ; le clip n'entre dans
 * RankSight que si l'auteur le propose lui-même. YouTube : vidéos « guess my rank » publiques, ajoutables directement
 * (lecteur intégré de YouTube, passage choisi, rang vérifié dans la vidéo, auteur crédité).
 */
export default function ScoutingPage() {
  const [overview, setOverview] = useState<ScoutOverviewDto | null>(null);
  const [status, setStatus] = useState<ScoutStatus>("NEW");
  const [game, setGame] = useState("");
  const [items, setItems] = useState<ScoutCandidateDto[] | null>(null);
  const [open, setOpen] = useState<{ id: string; msg: ScoutMessageDto; body: string } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [searching, setSearching] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [excluded, setExcluded] = useState<ScoutExcludedAuthorDto[]>([]);
  const [games, setGames] = useState<GameDto[]>([]);
  const [importing, setImporting] = useState<string | null>(null);
  useEffect(() => { fetch(`${API}/games`).then((r) => r.json()).then(setGames, () => undefined); }, []);

  const load = useCallback(() => {
    adminFetch<ScoutOverviewDto>("/scouting").then(setOverview, (e: Error) => setError(e.message));
    adminFetch<ScoutCandidateDto[]>(`/scouting/candidates?status=${status}${game ? `&game=${game}` : ""}`).then(setItems, (e: Error) => setError(e.message));
    adminFetch<ScoutExcludedAuthorDto[]>("/scouting/excluded").then(setExcluded, () => undefined);
  }, [status, game]);
  useEffect(load, [load]);

  const search = async () => {
    setSearching(true);
    setError(null);
    setInfo(null);
    try {
      const r = await adminFetch<{ found: number; added: number; shortlisted: number; errors: string | null }>("/scouting/search", { method: "POST" });
      setInfo(`${r.found} clips trouvés, ${r.added} nouveaux, ${r.shortlisted} ajoutés à la sélection du jour.${r.errors ? ` Problèmes : ${r.errors}` : ""}`);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const prepare = async (id: string) => {
    setError(null);
    try {
      const msg = await adminFetch<ScoutMessageDto>(`/scouting/candidates/${id}/message`, { method: "POST" });
      setOpen({ id, msg, body: msg.body });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const setCandidateStatus = async (id: string, next: "NEW" | "CONTACTED" | "DECLINED" | "DISMISSED", note = notes[id]?.trim(), excludeAuthor?: ScoutExcludeReason) => {
    setError(null);
    try {
      await adminFetch(`/scouting/candidates/${id}/status`, { method: "POST", body: JSON.stringify({ status: next, note: note || undefined, excludeAuthor }) });
      if (open?.id === id) setOpen(null);
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const include = async (id: string) => {
    try {
      await adminFetch(`/scouting/excluded/${id}`, { method: "DELETE" });
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** Twitch : pas de messagerie préremplie, le message est copié puis la chaîne s'ouvre. Reddit : message prérempli. */
  const send = async () => {
    if (!open) return;
    const { msg, body } = open;
    let url = msg.contactUrl;
    if (msg.prefilled) {
      const u = new URL(url);
      u.searchParams.set("message", body);
      url = u.toString();
    } else {
      await navigator.clipboard.writeText(body).catch(() => undefined);
      setInfo("Message copié : colle-le dans un message privé à la chaîne (bouton « Chuchoter » ou réseaux indiqués sur sa page).");
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const none = overview && !overview.sources.twitch && !overview.sources.reddit && !overview.sources.youtube;

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="font-display text-2xl font-bold">Recherche de clips</h1>
        <p className="text-sm text-muted">
          <b>YouTube</b> : vidéos courtes publiques où le joueur demande de deviner son rang (« guess my rank »), rang dévoilé dans la vidéo et absent
          du titre. Regarde-la jusqu&apos;au bout (ou lis la description) pour connaître le rang, puis « Ajouter directement » : choisis un passage de
          gameplay de {CLIP_DURATION_LABEL} avant la révélation. Le clip est lu avec le lecteur intégré de YouTube (rien n&apos;est téléchargé), publié
          aussitôt et crédité à la chaîne après la réponse des joueurs ; jamais repris sur nos réseaux sociaux.
          <br />
          <b>Twitch et Reddit</b> : clips dont le titre donne le rang (caméra annoncée, chaînes partenaires Twitch ou trop suivies : écartés d&apos;office).
          Pour chaque clip retenu, envoie une demande d&apos;accord à son auteur ; s&apos;il est d&apos;accord, il propose lui-même son clip avec le lien
          d&apos;invitation. « Caméra visible » ou « Créateur connu » écarte le clip et exclut son auteur pour toujours.
        </p>
      </header>

      <PartnersSection />

      {overview && (
        <section className="glass space-y-2 p-4 text-sm">
          <p>
            Twitch : <b className={overview.sources.twitch ? "text-success" : "text-muted"}>{overview.sources.twitch ? "configuré" : "non configuré"}</b>
            {" · "}Reddit : <b className={overview.sources.reddit ? "text-success" : "text-muted"}>{overview.sources.reddit ? "configuré" : "non configuré"}</b>
            {" · "}YouTube : <b className={overview.sources.youtube ? "text-success" : "text-muted"}>{overview.sources.youtube ? "configuré" : "non configuré"}</b>
            {" · "}Recherche automatique : {overview.dailyEnabled ? "chaque jour à 8 h" : "désactivée"} · {overview.perGame} clips par jeu et par jour · {overview.maxClips} clips Twitch lus par jeu sur les {overview.days} derniers jours
          </p>
          {overview.lastRun && (
            <p className="text-xs text-muted">
              Dernière recherche ({overview.lastRun.manual ? "manuelle" : "automatique"}) le {fmt(overview.lastRun.startedAt)} : {overview.lastRun.found} trouvés,{" "}
              {overview.lastRun.added} nouveaux, {overview.lastRun.shortlisted} retenus.
              {overview.lastRun.errors && <span className="text-danger"> {overview.lastRun.errors}</span>}
            </p>
          )}
          {none && (
            <p className="text-xs text-muted">
              Ajoute YOUTUBE_API_KEY (clé « YouTube Data API v3 » créée sur console.cloud.google.com), TWITCH_CLIENT_ID et TWITCH_CLIENT_SECRET
              (application créée sur dev.twitch.tv/console) et, si Reddit a approuvé ton accès à son API, REDDIT_CLIENT_ID et REDDIT_CLIENT_SECRET dans la
              configuration de l&apos;API, puis redémarre-la.
            </p>
          )}
          <button onClick={search} disabled={searching || !!none} className="btn-primary !py-1.5 text-xs">
            {searching ? "Recherche en cours…" : "Lancer une recherche maintenant"}
          </button>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {SCOUT_STATUSES.map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={`rounded-lg px-3 py-1.5 text-sm ${status === s ? "bg-violet text-white" : "text-muted"}`}>
            {SCOUT_STATUS_LABEL[s]}
            {overview ? ` (${overview.counts[s] ?? 0})` : ""}
          </button>
        ))}
        <select value={game} onChange={(e) => setGame(e.target.value)} className="input ml-auto !w-auto !py-1.5 text-sm">
          <option value="">Tous les jeux</option>
          {GAME_SLUGS.map((g) => <option key={g} value={g}>{GAME_NAMES[g]}</option>)}
        </select>
      </div>

      {info && <p className="text-sm text-success">{info}</p>}
      {error && <p className="text-sm text-danger">{error}</p>}

      {items === null ? (
        <p className="text-sm text-muted">Chargement…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted">Aucun clip.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((c, i) => (
            <li key={c.id} className="glass space-y-3 p-4 text-sm">
              {status === "NEW" && c.shortlistedOn && c.shortlistedOn !== items[i - 1]?.shortlistedOn && (
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Sélection du {day(c.shortlistedOn)}</p>
              )}
              <div className="flex gap-4">
                {c.thumbnailUrl && (
                  <img src={c.thumbnailUrl} alt="" className="h-20 w-36 shrink-0 rounded-lg object-cover" referrerPolicy="no-referrer" />
                )}
                <div className="min-w-0 space-y-1">
                  <a href={c.url} target="_blank" rel="noreferrer" className="block truncate font-medium underline">{c.title}</a>
                  <p className="text-xs text-muted">
                    {SCOUT_SOURCE_LABEL[c.source]} · {c.game.name} · {c.durationSec ? `${Math.round(c.durationSec)} s` : "durée inconnue"} ·{" "}
                    {c.views} {c.source === "TWITCH" ? "vues" : "points"}
                    {c.language ? ` · ${c.language}` : ""} · publié le {fmt(c.publishedAt)}
                  </p>
                  <p className="text-xs">
                    Auteur : <a href={c.authorUrl} target="_blank" rel="noreferrer" className="underline">{c.authorName}</a>
                    {c.rankHint && (
                      <span className="ml-2 rounded bg-surface px-1.5 py-0.5">
                        {c.source === "YOUTUBE" ? "Rang cité dans la description (à vérifier)" : "Rang dans le titre"} : {c.rankHint}
                      </span>
                    )}
                    {c.source === "YOUTUBE" && !c.rankHint && (
                      <span className="ml-2 rounded bg-surface px-1.5 py-0.5">
                        {c.episode ? "Épisode « guess the rank » : plusieurs clips, rang dévoilé après chacun" : "Rang dévoilé dans la vidéo : à vérifier"}
                      </span>
                    )}
                  </p>
                  {c.contactedAt && <p className="text-xs text-muted">Demande envoyée le {fmt(c.contactedAt)}</p>}
                  {c.note && <p className="text-xs text-muted">Note : {c.note}</p>}
                </div>
              </div>

              {c.status === "IMPORTED" && c.clipId && !c.episode && (
                <p className="text-xs">
                  Ajouté directement le {c.answeredAt ? fmt(c.answeredAt) : "—"} : il est dans <Link href="/clips" className="underline">Clips</Link> (acceptés).
                </p>
              )}

              {importing === c.id && (
                <ImportForm
                  candidate={c}
                  ranks={games.find((g) => g.slug === c.game.slug)?.ranks ?? []}
                  onCancel={() => setImporting(null)}
                  onDone={() => {
                    if (!c.episode) setImporting(null);
                    setInfo(c.episode ? "Passage ajouté : il fait maintenant partie des défis. Tu peux ajouter le clip suivant de l'épisode." : "Clip ajouté : il fait maintenant partie des défis.");
                    load();
                  }}
                />
              )}

              {c.status === "SUBMITTED" && c.clipId && (
                <p className="text-xs">
                  L&apos;auteur a proposé son clip le {c.answeredAt ? fmt(c.answeredAt) : "—"} : il attend la validation dans{" "}
                  <Link href="/clips" className="underline">Clips</Link>.
                </p>
              )}

              {open?.id === c.id && (
                <div className="space-y-2 rounded-lg border border-white/10 p-3">
                  <p className="text-xs text-muted">Objet : {open.msg.subject} · lien d&apos;invitation : {open.msg.inviteUrl}</p>
                  <textarea value={open.body} onChange={(e) => setOpen({ ...open, body: e.target.value })} rows={12} className="input w-full text-xs" />
                  <div className="flex flex-wrap gap-2">
                    <button onClick={send} className="btn-primary !py-1.5 text-xs">
                      {open.msg.prefilled ? "Ouvrir la messagerie Reddit (message prérempli)" : "Copier le message et ouvrir la chaîne Twitch"}
                    </button>
                    <button onClick={() => setCandidateStatus(c.id, "CONTACTED")} className="btn-ghost !py-1.5 text-xs">Message envoyé</button>
                    <button onClick={() => setOpen(null)} className="btn-ghost !py-1.5 text-xs">Fermer</button>
                  </div>
                </div>
              )}

              {c.status === "IMPORTED" && c.episode && importing !== c.id && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span>Des clips de cet épisode sont dans <Link href="/clips" className="underline">Clips</Link>.</span>
                  <button onClick={() => { setOpen(null); setImporting(c.id); }} className="btn-primary !py-1.5 text-xs">Ajouter un autre clip de l&apos;épisode</button>
                </div>
              )}

              {c.status !== "SUBMITTED" && c.status !== "IMPORTED" && (
                <div className="flex flex-wrap items-center gap-2">
                  {c.importable && importing !== c.id && (
                    <button onClick={() => { setOpen(null); setImporting(c.id); }} className="btn-primary !py-1.5 text-xs">
                      {c.episode ? "Découper l'épisode" : "Ajouter directement"}
                    </button>
                  )}
                  {(c.status === "NEW" || c.status === "CONTACTED") && open?.id !== c.id && (
                    <button onClick={() => prepare(c.id)} className={`${c.importable ? "btn-ghost" : "btn-primary"} !py-1.5 text-xs`}>
                      {c.status === "NEW" ? "Préparer la demande d'accord" : "Revoir le message"}
                    </button>
                  )}
                  <input
                    value={notes[c.id] ?? ""}
                    onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })}
                    maxLength={300}
                    placeholder="Note (facultative)"
                    className="input flex-1 !py-1.5 text-xs"
                  />
                  {c.status === "CONTACTED" && (
                    <button onClick={() => setCandidateStatus(c.id, "DECLINED")} className="btn-ghost !py-1.5 text-xs">Refus / pas de réponse</button>
                  )}
                  {(c.status === "NEW" || c.status === "CONTACTED") && (
                    <>
                      <button onClick={() => setCandidateStatus(c.id, "DISMISSED", "Caméra visible", "CAMERA")} title="Écarte ce clip et tous les clips de cet auteur, pour toujours" className="btn-ghost !py-1.5 text-xs">Caméra visible</button>
                      <button onClick={() => setCandidateStatus(c.id, "DISMISSED", "Créateur connu", "KNOWN")} title="Écarte ce clip et tous les clips de cet auteur, pour toujours" className="btn-ghost !py-1.5 text-xs">Créateur connu</button>
                      <button onClick={() => setCandidateStatus(c.id, "DISMISSED")} className="btn-ghost !py-1.5 text-xs">Écarter</button>
                    </>
                  )}
                  {(c.status === "DECLINED" || c.status === "DISMISSED") && (
                    <button onClick={() => setCandidateStatus(c.id, "NEW")} className="btn-ghost !py-1.5 text-xs">Remettre à contacter</button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {excluded.length > 0 && (
        <details className="glass p-4 text-sm">
          <summary className="cursor-pointer font-medium">Auteurs exclus ({excluded.length})</summary>
          <ul className="mt-3 space-y-1">
            {excluded.map((a) => (
              <li key={a.id} className="flex items-center gap-2 text-xs">
                <span className="flex-1">
                  {SCOUT_SOURCE_LABEL[a.source]} · {a.authorName} · {SCOUT_EXCLUDE_REASON_LABEL[a.reason]}
                </span>
                <button onClick={() => include(a.id)} className="btn-ghost !py-1 text-xs">Retirer de la liste</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/**
 * Ajout direct d'une vidéo YouTube repérée : rang vérifié dans la vidéo, passage de gameplay choisi avant la révélation,
 * aperçu de ce que verront les joueurs
 */
function ImportForm({ candidate, ranks, onCancel, onDone }: {
  candidate: ScoutCandidateDto; ranks: { id: string; name: string }[]; onCancel: () => void; onDone: () => void;
}) {
  const [rankId, setRankId] = useState(ranks.find((r) => r.name === candidate.rankHint)?.id ?? "");
  const [start, setStart] = useState("0:00");
  const [duration, setDuration] = useState(String(Math.min(CLIP_MAX_SEC, Math.max(CLIP_MIN_SEC, Math.floor((candidate.durationSec ?? 30) * 0.6)))));
  const [added, setAdded] = useState(0);
  const [difficulty, setDifficulty] = useState(3);
  const [pseudo, setPseudo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const videoId = parseClipLink(candidate.url)?.videoId;
  const startSec = parseClipClock(start);
  const durationSec = Number(duration.replace(",", "."));
  const ok = !!rankId && startSec !== null && Number.isFinite(durationSec) && durationSec >= CLIP_MIN_SEC && durationSec <= CLIP_MAX_SEC;

  const submit = async () => {
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await adminFetch(`/scouting/candidates/${candidate.id}/import`, {
        method: "POST",
        body: JSON.stringify({ rankId, startSec, durationSec, difficulty, inGamePseudo: pseudo.trim() || undefined }),
      });
      setAdded((n) => n + 1);
      if (candidate.episode) {
        // Clip suivant de l'épisode : rang à choisir de nouveau, début à reprendre après ce passage
        setRankId("");
        setStart(formatClipClock((startSec ?? 0) + durationSec));
      }
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-lg border border-white/10 p-3">
      {candidate.episode ? (
        <p className="text-xs text-muted">
          Épisode de {candidate.durationSec ? formatClipClock(candidate.durationSec) : "durée inconnue"} : regarde-le sur YouTube et note, pour chaque clip,
          le moment où il commence et le rang dévoilé. Ajoute chaque clip comme un passage qui s&apos;arrête avant la révélation (et avant que l&apos;animateur
          ne dise le rang). {added > 0 && `${added} passage${added > 1 ? "s" : ""} ajouté${added > 1 ? "s" : ""} depuis l'ouverture.`}
        </p>
      ) : (
        <p className="text-xs text-muted">
          Regarde la vidéo en entier sur YouTube pour connaître le rang réel, puis choisis un passage de gameplay qui ne le montre pas (avant la révélation).
          Vidéo de {candidate.durationSec ? `${Math.round(candidate.durationSec)} s` : "durée inconnue"}.
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-4">
        <select value={rankId} onChange={(e) => setRankId(e.target.value)} aria-label="Rang réel" className="input !py-1.5 text-xs sm:col-span-2">
          <option value="">Rang réel du joueur</option>
          {ranks.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <input value={start} onChange={(e) => setStart(e.target.value)} aria-label="Début (m:ss)" placeholder="Début (m:ss)" className="input !py-1.5 text-xs" />
        <input value={duration} onChange={(e) => setDuration(e.target.value)} aria-label="Durée (s)" placeholder="Durée (s)" inputMode="decimal" className="input !py-1.5 text-xs" />
        <input value={pseudo} onChange={(e) => setPseudo(e.target.value)} maxLength={32} placeholder="Pseudo en jeu (facultatif)" className="input !py-1.5 text-xs sm:col-span-2" />
        <label className="flex items-center gap-2 text-xs sm:col-span-2">Difficulté {difficulty}/5
          <input type="range" min={1} max={5} value={difficulty} onChange={(e) => setDifficulty(+e.target.value)} className="flex-1" />
        </label>
      </div>
      {videoId && startSec !== null && ok && (
        <iframe key={`${startSec}-${durationSec}`} src={clipEmbedUrl("YOUTUBE", videoId, startSec, durationSec)} title="Aperçu du passage" allow="autoplay; encrypted-media; fullscreen" referrerPolicy="strict-origin-when-cross-origin" className="aspect-video w-full max-w-lg rounded-lg bg-black" />
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button onClick={submit} disabled={!ok || busy} className="btn-primary !py-1.5 text-xs">{busy ? "Vérification de la vidéo…" : "Publier ce passage"}</button>
        <button onClick={onCancel} className="btn-ghost !py-1.5 text-xs">Annuler</button>
      </div>
    </div>
  );
}

/**
 * Streamers partenaires : le compte Twitch de l'équipe envoie un seul message privé aux streamers qui ont plusieurs clips
 * repérés (rang dans le titre), avec un lien où ils choisissent leurs clips et donnent leur accord ; les clips choisis
 * arrivent dans « Clips » (en attente) avec le rang du titre, à vérifier.
 */
function PartnersSection() {
  const [data, setData] = useState<PartnerOverviewDto | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    adminFetch<PartnerOverviewDto>("/scouting/partners").then(setData, (e: Error) => setInfo(e.message));
  }, []);
  useEffect(() => {
    load();
    const back = new URLSearchParams(window.location.search).get("twitch");
    const text = back === "ok" ? "Compte Twitch connecté : il enverra les messages privés." : back === "refus" ? "Connexion Twitch annulée." : back === "erreur" ? "La connexion Twitch a échoué, réessaie." : null;
    if (text) setTimeout(() => setInfo(text), 0);
  }, [load]);

  const connect = async () => {
    try {
      const { url } = await adminFetch<{ url: string }>("/scouting/partners/sender", { method: "POST" });
      window.location.assign(url);
    } catch (e) {
      setInfo((e as Error).message);
    }
  };
  const disconnect = async () => {
    await adminFetch("/scouting/partners/sender", { method: "DELETE" }).catch((e: Error) => setInfo(e.message));
    load();
  };
  const send = async () => {
    setBusy(true);
    setInfo(null);
    try {
      const r = await adminFetch<{ sent: number; failed: number; remaining: number }>("/scouting/partners/send", { method: "POST", body: "{}" });
      setInfo(`${r.sent} message(s) envoyé(s), ${r.failed} refusé(s) par Twitch (messages privés fermés). ${r.remaining} streamer(s) restent pour les prochains jours.`);
      load();
    } catch (e) {
      setInfo((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) return info ? <p className="text-sm text-danger">{info}</p> : null;
  const accepted = data.invites.filter((i) => i.status === "ACCEPTED");
  return (
    <section className="glass space-y-3 p-4 text-sm">
      <h2 className="font-display text-lg font-semibold">Streamers partenaires (message privé Twitch automatique)</h2>
      <p className="text-muted">
        Les streamers qui ont au moins {data.minClips} clips repérés reçoivent <b>un seul</b> message privé depuis ton compte Twitch, avec un lien où ils
        se connectent avec Twitch, choisissent leurs clips et donnent leur accord. Les clips choisis sont téléchargés par l&apos;API officielle de Twitch et
        arrivent dans <Link href="/clips" className="underline">Clips</Link> (en attente), avec le rang cité dans le titre : vérifie-le avant d&apos;accepter.
        Sans réponse, rien n&apos;est utilisé et le streamer n&apos;est jamais relancé.
        {data.daily ? ` Envoi automatique chaque jour à 14 h, ${data.perDay} messages au plus.` : " Envoi automatique désactivé (SCOUTING_PARTNER_DAILY=false)."}
      </p>
      {!data.twitchReady ? (
        <p className="text-danger">Twitch n&apos;est pas configuré (TWITCH_CLIENT_ID et TWITCH_CLIENT_SECRET).</p>
      ) : data.sender.connected ? (
        <div className="flex flex-wrap items-center gap-3">
          <span>Compte d&apos;envoi : <b className="text-success">{data.sender.login}</b></span>
          <span className="text-muted">· {data.sentToday}/{data.perDay} aujourd&apos;hui · {data.eligible} streamer(s) à contacter</span>
          <button onClick={send} disabled={busy || !data.eligible || data.sentToday >= data.perDay} className="btn-primary !py-1.5 text-xs">
            {busy ? "Envoi…" : "Envoyer maintenant"}
          </button>
          <button onClick={disconnect} className="btn-ghost !py-1.5 text-xs">Déconnecter le compte</button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-muted">Aucun compte d&apos;envoi. Connecte ton compte Twitch (il doit avoir un numéro de téléphone vérifié). {data.eligible} streamer(s) à contacter.</span>
          <button onClick={connect} className="btn-primary !py-1.5 text-xs">Connecter mon compte Twitch</button>
        </div>
      )}
      {info && <p role="status">{info}</p>}
      {data.invites.length > 0 && (
        <details>
          <summary className="cursor-pointer">Messages envoyés ({data.invites.length}, {accepted.length} accord(s), {accepted.reduce((n, i) => n + i.importedClips, 0)} clip(s) reçus)</summary>
          <ul className="mt-2 space-y-1">
            {data.invites.map((i) => (
              <li key={i.id} className="flex flex-wrap gap-2">
                <a href={`https://www.twitch.tv/${i.login}`} target="_blank" rel="noreferrer" className="underline">{i.displayName}</a>
                <span className={i.status === "ACCEPTED" ? "text-success" : i.status === "FAILED" ? "text-danger" : "text-muted"}>{PARTNER_STATUS_LABEL[i.status]}</span>
                <span className="text-muted">· {i.clipCount} clip(s) repéré(s){i.importedClips ? ` · ${i.importedClips} reçu(s)` : ""}{i.sentAt ? ` · ${fmt(i.sentAt)}` : ""}{i.error ? ` · ${i.error}` : ""}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
