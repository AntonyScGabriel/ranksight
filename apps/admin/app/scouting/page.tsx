"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  GAME_NAMES, GAME_SLUGS, SCOUT_EXCLUDE_REASON_LABEL, SCOUT_SOURCE_LABEL, SCOUT_STATUSES, SCOUT_STATUS_LABEL,
  type ScoutCandidateDto, type ScoutExcludeReason, type ScoutExcludedAuthorDto, type ScoutMessageDto, type ScoutOverviewDto, type ScoutStatus,
} from "@ranksight/shared";
import { adminFetch } from "@/lib/api";

const fmt = (d: string) => new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/**
 * Recherche de clips sur Twitch et Reddit (API officielles). Chaque jour, une courte sélection par jeu ; pour chaque clip,
 * une demande d'accord prête à envoyer à son auteur, avec un lien d'invitation. Un clip n'entre dans RankSight que si
 * l'auteur le propose lui-même avec ce lien : il passe alors la validation habituelle dans « Clips ».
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

  const none = overview && !overview.sources.twitch && !overview.sources.reddit;

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="font-display text-2xl font-bold">Recherche de clips</h1>
        <p className="text-sm text-muted">
          Clips de gameplay trouvés sur Twitch et Reddit par leurs API officielles, seulement quand le titre donne le rang (rang inconnu ou caméra
          annoncée, chaînes partenaires Twitch ou trop suivies : écartés d&apos;office). Vérifie la vignette : « Caméra visible » ou « Créateur connu »
          écarte le clip et exclut son auteur pour toujours. Rien n&apos;est téléchargé ni publié : pour chaque clip retenu, envoie une
          demande d&apos;accord à son auteur. S&apos;il est d&apos;accord, il propose lui-même son clip avec le lien d&apos;invitation (en indiquant son vrai
          rang), puis le clip passe la validation habituelle. Sans réponse ou en cas de refus, le clip n&apos;est jamais utilisé.
        </p>
      </header>

      {overview && (
        <section className="glass space-y-2 p-4 text-sm">
          <p>
            Twitch : <b className={overview.sources.twitch ? "text-success" : "text-muted"}>{overview.sources.twitch ? "configuré" : "non configuré"}</b>
            {" · "}Reddit : <b className={overview.sources.reddit ? "text-success" : "text-muted"}>{overview.sources.reddit ? "configuré" : "non configuré"}</b>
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
              Ajoute TWITCH_CLIENT_ID et TWITCH_CLIENT_SECRET (application créée sur dev.twitch.tv/console) et, si Reddit a approuvé ton accès à son
              API, REDDIT_CLIENT_ID et REDDIT_CLIENT_SECRET dans la configuration de l&apos;API, puis redémarre-la.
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
                    {c.rankHint && <span className="ml-2 rounded bg-surface px-1.5 py-0.5">Rang dans le titre : {c.rankHint}</span>}
                  </p>
                  {c.contactedAt && <p className="text-xs text-muted">Demande envoyée le {fmt(c.contactedAt)}</p>}
                  {c.note && <p className="text-xs text-muted">Note : {c.note}</p>}
                </div>
              </div>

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

              {c.status !== "SUBMITTED" && (
                <div className="flex flex-wrap items-center gap-2">
                  {(c.status === "NEW" || c.status === "CONTACTED") && open?.id !== c.id && (
                    <button onClick={() => prepare(c.id)} className="btn-primary !py-1.5 text-xs">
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
