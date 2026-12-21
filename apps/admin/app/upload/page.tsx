"use client";

import { useEffect, useState } from "react";
import {
  CLIP_DURATION_LABEL, CLIP_LINK_PROVIDER_LABEL, CLIP_MAX_SEC, CLIP_MIN_SEC, clipDurationOk, clipEmbedUrl, clipLinkHasStart, formatClipClock, parseClipClock,
  parseClipLink, type ClipLink, type ClipLinkProvider,
  GAME_PLATFORMS, InGamePseudo, PLATFORM_LABEL, REGION_LABEL, REGIONS, firstIssue,
  type GameDto, type GameSlug, type Platform, type Region,
} from "@ranksight/shared";
import { adminFetch, uploadFile } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/v1";

export default function UploadPage() {
  const [games, setGames] = useState<GameDto[]>([]);
  const [mode, setMode] = useState<"file" | "link" | "bulk">("file");
  useEffect(() => { fetch(`${API}/games`).then((r) => r.json()).then(setGames); }, []);
  return (
    <div className={`${mode === "bulk" ? "max-w-5xl" : "max-w-xl"} space-y-4`}>
      <div className="inline-flex rounded-xl border border-line bg-surface p-1" role="tablist" aria-label="Type de clip">
        {([["file", "Fichier vidéo"], ["link", "Lien YouTube, Medal ou TikTok"], ["bulk", "Plusieurs liens"]] as const).map(([m, label]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`rounded-lg px-3 py-1.5 text-sm ${mode === m ? "bg-violet text-white" : "text-muted hover:text-ink"}`}>
            {label}
          </button>
        ))}
      </div>
      {mode === "file" ? <FileClipForm games={games} /> : mode === "link" ? <LinkClipForm games={games} /> : <BulkLinkForm games={games} />}
    </div>
  );
}

/** Aperçu du lecteur intégré, au format vertical pour TikTok */
function LinkPreview({ provider, videoId, startSec, durationSec }: { provider: ClipLinkProvider; videoId: string; startSec: number; durationSec: number }) {
  return (
    <iframe
      key={`${videoId}-${startSec}-${durationSec}`}
      src={clipEmbedUrl(provider, videoId, startSec, durationSec)}
      title="Aperçu"
      allow="autoplay; encrypted-media; fullscreen"
      referrerPolicy="strict-origin-when-cross-origin"
      className={provider === "TIKTOK" ? "mx-auto aspect-[9/16] h-[480px] max-w-full rounded-xl bg-black" : "aspect-video w-full rounded-xl bg-black"}
    />
  );
}

/**
 * Clip publié à partir d'un lien YouTube, Medal ou TikTok public, sans fichier ni envoi d'un joueur : lu avec le lecteur
 * intégré du fournisseur (passage choisi pour YouTube, légende masquée pour TikTok), jamais téléchargé, auteur de la vidéo
 * crédité après la réponse.
 */
function LinkClipForm({ games }: { games: GameDto[] }) {
  const [gameId, setGameId] = useState("");
  const [rankId, setRankId] = useState("");
  const [link, setLink] = useState("");
  const [start, setStart] = useState("0:00");
  const [duration, setDuration] = useState("20");
  const [difficulty, setDifficulty] = useState(3);
  const [inGamePseudo, setInGamePseudo] = useState("");
  const [proofUrl, setProofUrl] = useState("");
  const [creditName, setCreditName] = useState("");
  const [creditUrl, setCreditUrl] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const game = games.find((g) => g.id === gameId);
  const parsed = link.trim() ? parseClipLink(link) : null;
  const startSec = parsed && clipLinkHasStart(parsed.provider) ? parseClipClock(start) : 0;
  const durationSec = Number(duration.replace(",", "."));
  const durationOk = Number.isFinite(durationSec) && durationSec >= CLIP_MIN_SEC && durationSec <= CLIP_MAX_SEC;
  const ready = !!(game && rankId && parsed && startSec !== null && durationOk);

  const pickLink = (v: string) => {
    setLink(v);
    // Le moment du lien (t=) devient le début du passage
    const p = parseClipLink(v);
    if (p?.startSec) setStart(formatClipClock(p.startSec));
  };

  const submit = async () => {
    if (!ready || !parsed) return;
    const pseudo = inGamePseudo.trim() ? InGamePseudo.safeParse(inGamePseudo) : null;
    if (pseudo && !pseudo.success) return setStatus({ ok: false, text: firstIssue(pseudo.error) });
    setBusy(true);
    setStatus(null);
    try {
      await adminFetch("/clips/link", {
        method: "POST",
        body: JSON.stringify({
          gameId, rankId, link: link.trim(), startSec: startSec ?? 0, durationSec, difficulty, inGamePseudo: pseudo?.data,
          proofUrl: proofUrl.trim() || undefined, creditName: creditName.trim() || undefined, creditUrl: creditUrl.trim() || undefined,
        }),
      });
      setStatus({ ok: true, text: "Clip publié : il fait maintenant partie des défis." });
      setLink(""); setStart("0:00"); setInGamePseudo(""); setProofUrl(""); setCreditName(""); setCreditUrl("");
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="glass space-y-5 p-6">
      <h1 className="font-display text-2xl font-bold">Ajouter un clip à partir d&apos;un lien</h1>
      <p className="text-sm text-muted">
        Vidéo publique YouTube, Medal ou TikTok, lue avec le lecteur intégré du site d&apos;origine : rien n&apos;est téléchargé, l&apos;auteur est crédité
        après la réponse des joueurs, et le clip n&apos;est jamais repris sur nos réseaux sociaux. Publié directement. Vérifie le rang réel
        (fin de la vidéo, description, tracker) et que ni le titre ni le passage choisi ne le montrent. TikTok : la légende n&apos;est pas affichée
        aux joueurs, une vidéo dont la légende donne le rang convient donc (utilise l&apos;adresse complète tiktok.com/@pseudo/video/…).
      </p>
      <select value={gameId} onChange={(e) => { setGameId(e.target.value); setRankId(""); }} className="w-full rounded-lg border border-line bg-surface p-2.5">
        <option value="">Choisir un jeu</option>
        {games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      <select value={rankId} onChange={(e) => setRankId(e.target.value)} disabled={!game} className="w-full rounded-lg border border-line bg-surface p-2.5">
        <option value="">{game ? "Rang réel du joueur" : "Choisis d'abord un jeu"}</option>
        {game?.ranks.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
      <input value={link} onChange={(e) => pickLink(e.target.value)} placeholder="https://www.youtube.com/watch?v=…, https://medal.tv/games/…/clips/… ou https://www.tiktok.com/@…/video/…" className="w-full rounded-lg border border-line bg-surface p-2.5" />
      {link.trim() && !parsed && <p className="text-sm text-danger">Seuls les liens YouTube, Medal et TikTok sont acceptés (TikTok : adresse complète, pas un lien court vm.tiktok.com).</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm"><span className="hud-label">Début (m:ss)</span>
          <input value={parsed && !clipLinkHasStart(parsed.provider) ? "clip entier" : start} onChange={(e) => setStart(e.target.value)} disabled={!!parsed && !clipLinkHasStart(parsed.provider)} className="w-full rounded-lg border border-line bg-surface p-2.5" />
        </label>
        <label className="space-y-1 text-sm"><span className="hud-label">Durée (s)</span>
          <input value={duration} onChange={(e) => setDuration(e.target.value)} inputMode="decimal" className="w-full rounded-lg border border-line bg-surface p-2.5" />
        </label>
        <label className="space-y-1 text-sm"><span className="hud-label">Difficulté : {difficulty}/5</span>
          <input type="range" min={1} max={5} value={difficulty} onChange={(e) => setDifficulty(+e.target.value)} className="w-full" />
        </label>
      </div>
      {!durationOk && <p className="text-sm text-danger">Durée de {CLIP_DURATION_LABEL}{parsed && !clipLinkHasStart(parsed.provider) ? ` (durée du clip ${CLIP_LINK_PROVIDER_LABEL[parsed.provider]})` : ""}.</p>}
      {parsed && startSec !== null && durationOk && (
        <div className="space-y-1">
          <p className="hud-label">Ce que verront les joueurs ({CLIP_LINK_PROVIDER_LABEL[parsed.provider]})</p>
          <LinkPreview provider={parsed.provider} videoId={parsed.videoId} startSec={startSec} durationSec={durationSec} />
        </div>
      )}
      <input value={inGamePseudo} onChange={(e) => setInGamePseudo(e.target.value)} maxLength={32} placeholder="Pseudo en jeu du joueur filmé (facultatif)" className="w-full rounded-lg border border-line bg-surface p-2.5" />
      <input type="url" value={proofUrl} onChange={(e) => setProofUrl(e.target.value)} placeholder="Preuve du rang (facultatif : par défaut, la vidéo elle-même)" className="w-full rounded-lg border border-line bg-surface p-2.5" />
      <div className="grid gap-3 sm:grid-cols-2">
        <input value={creditName} onChange={(e) => setCreditName(e.target.value)} maxLength={100} placeholder="Auteur crédité (auto si vide)" className="w-full rounded-lg border border-line bg-surface p-2.5" />
        <input type="url" value={creditUrl} onChange={(e) => setCreditUrl(e.target.value)} placeholder="Lien de l'auteur (auto si vide)" className="w-full rounded-lg border border-line bg-surface p-2.5" />
      </div>
      <button onClick={submit} disabled={!ready || busy} className="btn-primary w-full">{busy ? "Vérification de la vidéo…" : "Publier le clip"}</button>
      {status && <p role="status" className={`text-sm ${status.ok ? "text-success" : "text-danger"}`}>{status.text}</p>}
    </div>
  );
}

type BulkRow = { key: string; link: string; parsed: ClipLink; rankId: string; start: string; duration: string; result?: { ok: boolean; text: string } };

/**
 * Plusieurs clips à lien d'un coup : les liens collés (un par ligne) deviennent une liste où l'on choisit pour chacun le
 * rang réel, la durée et, pour YouTube, le début du passage ; chaque clip est ensuite publié comme un ajout par lien
 * (même vérification : vidéo en ligne, titre qui ne donne pas le rang, passage pas déjà dans le jeu).
 */
function BulkLinkForm({ games }: { games: GameDto[] }) {
  const [gameId, setGameId] = useState("");
  const [text, setText] = useState("");
  const [rows, setRows] = useState<BulkRow[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const game = games.find((g) => g.id === gameId);

  const prepare = () => {
    const seen = new Set(rows.map((r) => r.key));
    const next: BulkRow[] = [];
    const bad: string[] = [];
    for (const line of text.split(/\s+/).map((l) => l.trim()).filter(Boolean)) {
      const p = parseClipLink(line);
      if (!p) { bad.push(line); continue; }
      const key = `${p.provider}:${p.videoId}:${p.startSec ?? 0}`;
      if (seen.has(key)) continue;
      seen.add(key);
      next.push({ key, link: line, parsed: p, rankId: "", start: formatClipClock(p.startSec ?? 0), duration: "20" });
    }
    setRows([...rows, ...next]);
    setRejected(bad);
    setText("");
  };

  const update = (key: string, patch: Partial<BulkRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const valid = (r: BulkRow) => {
    const d = Number(r.duration.replace(",", "."));
    const s = clipLinkHasStart(r.parsed.provider) ? parseClipClock(r.start) : 0;
    return !!r.rankId && s !== null && Number.isFinite(d) && d >= CLIP_MIN_SEC && d <= CLIP_MAX_SEC;
  };
  const todo = rows.filter((r) => !r.result?.ok);

  const publishAll = async () => {
    if (!game) return;
    setBusy(true);
    for (const r of todo) {
      if (!valid(r)) { update(r.key, { result: { ok: false, text: "Rang, début ou durée manquant." } }); continue; }
      try {
        await adminFetch("/clips/link", {
          method: "POST",
          body: JSON.stringify({
            gameId, rankId: r.rankId, link: r.link, durationSec: Number(r.duration.replace(",", ".")), difficulty: 3,
            startSec: clipLinkHasStart(r.parsed.provider) ? parseClipClock(r.start) ?? 0 : 0,
          }),
        });
        update(r.key, { result: { ok: true, text: "Publié" } });
      } catch (e) {
        update(r.key, { result: { ok: false, text: (e as Error).message } });
      }
    }
    setBusy(false);
  };

  return (
    <div className="glass space-y-5 p-6">
      <h1 className="font-display text-2xl font-bold">Ajouter plusieurs clips à partir de liens</h1>
      <p className="text-sm text-muted">
        Colle des liens YouTube, Medal ou TikTok (un par ligne), tous du même jeu, puis indique pour chacun le rang réel et la durée (et le
        début du passage pour YouTube). Chaque clip est vérifié et publié séparément, comme un ajout par lien ; l&apos;auteur est crédité
        automatiquement (chaîne YouTube, compte Medal, compte TikTok lu dans l&apos;adresse).
      </p>
      <select value={gameId} onChange={(e) => { setGameId(e.target.value); setRows((rs) => rs.map((r) => ({ ...r, rankId: "" }))); }} className="w-full rounded-lg border border-line bg-surface p-2.5">
        <option value="">Choisir un jeu</option>
        {games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder={"https://www.tiktok.com/@pseudo/video/7412345678901234567\nhttps://medal.tv/games/valorant/clips/…\nhttps://www.youtube.com/watch?v=…&t=95"} className="w-full rounded-lg border border-line bg-surface p-2.5 font-mono text-xs" />
      <button onClick={prepare} disabled={!text.trim()} className="btn-ghost">Ajouter ces liens à la liste</button>
      {rejected.length > 0 && <p className="text-sm text-danger">Liens non reconnus (TikTok : adresse complète, pas vm.tiktok.com) : {rejected.join(" · ")}</p>}

      {rows.length > 0 && (
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.key} className="space-y-2 rounded-lg border border-line p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">{CLIP_LINK_PROVIDER_LABEL[r.parsed.provider]}</span>
                <a href={r.link} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate underline">{r.link}</a>
                <select value={r.rankId} onChange={(e) => update(r.key, { rankId: e.target.value })} disabled={!game || !!r.result?.ok} aria-label="Rang réel" className="rounded-lg border border-line bg-surface p-1.5 text-xs">
                  <option value="">{game ? "Rang réel" : "Choisis le jeu"}</option>
                  {game?.ranks.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                </select>
                {clipLinkHasStart(r.parsed.provider) && (
                  <input value={r.start} onChange={(e) => update(r.key, { start: e.target.value })} aria-label="Début (m:ss)" title="Début (m:ss)" className="w-16 rounded-lg border border-line bg-surface p-1.5 text-xs" />
                )}
                <input value={r.duration} onChange={(e) => update(r.key, { duration: e.target.value })} inputMode="decimal" aria-label="Durée (s)" title="Durée (s)" className="w-14 rounded-lg border border-line bg-surface p-1.5 text-xs" />
                <span className="text-xs text-muted">s</span>
                <button onClick={() => setPreview(preview === r.key ? null : r.key)} className="text-xs underline">{preview === r.key ? "Masquer" : "Aperçu"}</button>
                {!r.result?.ok && <button onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="text-xs text-danger">Retirer</button>}
              </div>
              {r.result && <p className={`text-xs ${r.result.ok ? "text-success" : "text-danger"}`}>{r.result.text}</p>}
              {preview === r.key && (
                <LinkPreview provider={r.parsed.provider} videoId={r.parsed.videoId} startSec={parseClipClock(r.start) ?? 0} durationSec={Number(r.duration) || 20} />
              )}
            </div>
          ))}
          <button onClick={publishAll} disabled={!game || busy || !todo.length} className="btn-primary w-full">
            {busy ? "Publication…" : `Publier ${todo.length} clip${todo.length > 1 ? "s" : ""}`}
          </button>
        </div>
      )}
    </div>
  );
}

/** Clip envoyé en fichier vidéo (accord écrit de l'auteur obligatoire) */
function FileClipForm({ games }: { games: GameDto[] }) {
  const [gameId, setGameId] = useState("");
  const [rankId, setRankId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [proofUrl, setProofUrl] = useState("");
  const [inGamePseudo, setInGamePseudo] = useState("");
  const [platform, setPlatform] = useState<Platform | "">("");
  const [region, setRegion] = useState<Region | "">("");
  const [consent, setConsent] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<string | null>(null);

  const game = games.find((g) => g.id === gameId);
  const platforms = game ? GAME_PLATFORMS[game.slug as GameSlug] ?? [] : [];

  const duration = (f: File) =>
    new Promise<number>((res) => {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => { res(v.duration); URL.revokeObjectURL(v.src); };
      v.src = URL.createObjectURL(f);
    });

  const submit = async () => {
    if (!file || !rankId || !consent) return;
    const pseudo = inGamePseudo.trim() ? InGamePseudo.safeParse(inGamePseudo) : null;
    if (pseudo && !pseudo.success) return setStatus(firstIssue(pseudo.error));
    try {
      const durationSec = await duration(file);
      if (!clipDurationOk(durationSec)) return setStatus(`Le clip doit durer de ${CLIP_DURATION_LABEL}.`);
      setStatus("Envoi…");
      const storageKey = await uploadFile(file, setProgress);
      await adminFetch("/clips", {
        method: "POST",
        body: JSON.stringify({
          gameId, rankId, storageKey, durationSec, proofUrl: proofUrl || undefined, creatorConsent: true,
          inGamePseudo: pseudo?.data, platform: platform || undefined, region: region || undefined,
        }),
      });
      setStatus("Clip publié : il fait maintenant partie des défis.");
      setFile(null); setProgress(0); setInGamePseudo("");
    } catch (e) {
      setStatus((e as Error).message);
    }
  };

  return (
    <div className="glass space-y-5 p-6">
      <h1 className="font-display text-2xl font-bold">Ajouter un clip</h1>
      <p className="text-sm text-muted">Les clips ajoutés par l&apos;équipe sont publiés directement.</p>
      <select value={gameId} onChange={(e) => { setGameId(e.target.value); setRankId(""); setPlatform(""); }} className="w-full rounded-lg border border-line bg-surface p-2.5">
        <option value="">Choisir un jeu</option>
        {games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      <select value={rankId} onChange={(e) => setRankId(e.target.value)} disabled={!game} className="w-full rounded-lg border border-line bg-surface p-2.5">
        <option value="">{game ? "Rang réel du joueur" : "Choisis d'abord un jeu"}</option>
        {game?.ranks.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
      <input value={inGamePseudo} onChange={(e) => setInGamePseudo(e.target.value)} maxLength={32} placeholder="Pseudo en jeu du joueur filmé (facultatif)" className="w-full rounded-lg border border-line bg-surface p-2.5" />
      <div className="grid gap-3 sm:grid-cols-2">
        <select value={platform} onChange={(e) => setPlatform(e.target.value as Platform | "")} disabled={platforms.length < 2} className="w-full rounded-lg border border-line bg-surface p-2.5">
          <option value="">{platforms.length === 1 ? PLATFORM_LABEL[platforms[0]] : "Plateforme (facultatif)"}</option>
          {platforms.length > 1 && platforms.map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}
        </select>
        <select value={region} onChange={(e) => setRegion(e.target.value as Region | "")} className="w-full rounded-lg border border-line bg-surface p-2.5">
          <option value="">Région (facultatif)</option>
          {REGIONS.map((r) => <option key={r} value={r}>{REGION_LABEL[r]}</option>)}
        </select>
      </div>
      <input type="url" placeholder="Preuve du rang (lien tracker / match history)" value={proofUrl} onChange={(e) => setProofUrl(e.target.value)} className="w-full rounded-lg border border-line bg-surface p-2.5" />
      <input type="file" accept="video/mp4,video/webm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm text-muted file:mr-4 file:rounded-lg file:border-0 file:bg-violet file:px-4 file:py-2 file:text-white" />
      <label className="flex items-start gap-2 text-sm text-muted">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
        L’auteur du clip a donné son accord écrit pour sa diffusion sur RankGuess.
      </label>
      {progress > 0 && <div className="h-2 rounded-full bg-white/5"><div className="h-full rounded-full bg-neon" style={{ width: `${progress * 100}%` }} /></div>}
      <button onClick={submit} disabled={!file || !rankId || !consent} className="btn-primary w-full">Envoyer</button>
      {status && <p className="text-sm">{status}</p>}
    </div>
  );
}
