"use client";

import { useEffect, useState } from "react";
import {
  CLIP_DURATION_LABEL, CLIP_LINK_PROVIDER_LABEL, CLIP_MAX_SEC, CLIP_MIN_SEC, clipDurationOk, clipEmbedUrl, formatClipClock, parseClipClock, parseClipLink,
  GAME_PLATFORMS, InGamePseudo, PLATFORM_LABEL, REGION_LABEL, REGIONS, firstIssue,
  type GameDto, type GameSlug, type Platform, type Region,
} from "@ranksight/shared";
import { adminFetch, uploadFile } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/v1";

export default function UploadPage() {
  const [games, setGames] = useState<GameDto[]>([]);
  const [mode, setMode] = useState<"file" | "link">("file");
  useEffect(() => { fetch(`${API}/games`).then((r) => r.json()).then(setGames); }, []);
  return (
    <div className="max-w-xl space-y-4">
      <div className="inline-flex rounded-xl border border-line bg-surface p-1" role="tablist" aria-label="Type de clip">
        {([["file", "Fichier vidéo"], ["link", "Lien YouTube ou Medal"]] as const).map(([m, label]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`rounded-lg px-3 py-1.5 text-sm ${mode === m ? "bg-violet text-white" : "text-muted hover:text-ink"}`}>
            {label}
          </button>
        ))}
      </div>
      {mode === "file" ? <FileClipForm games={games} /> : <LinkClipForm games={games} />}
    </div>
  );
}

/**
 * Clip publié à partir d'un lien YouTube ou Medal public, sans fichier ni envoi d'un joueur : lu avec le lecteur intégré
 * du fournisseur (passage choisi pour YouTube), jamais téléchargé, auteur de la vidéo crédité après la réponse.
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
  const startSec = parsed?.provider === "YOUTUBE" ? parseClipClock(start) : 0;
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
        Vidéo publique YouTube ou Medal, lue avec le lecteur intégré du site d&apos;origine : rien n&apos;est téléchargé, l&apos;auteur est crédité
        après la réponse des joueurs, et le clip n&apos;est jamais repris sur nos réseaux sociaux. Publié directement. Vérifie le rang réel
        (fin de la vidéo, description, tracker) et que ni le titre ni le passage choisi ne le montrent.
      </p>
      <select value={gameId} onChange={(e) => { setGameId(e.target.value); setRankId(""); }} className="w-full rounded-lg border border-line bg-surface p-2.5">
        <option value="">Choisir un jeu</option>
        {games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      <select value={rankId} onChange={(e) => setRankId(e.target.value)} disabled={!game} className="w-full rounded-lg border border-line bg-surface p-2.5">
        <option value="">{game ? "Rang réel du joueur" : "Choisis d'abord un jeu"}</option>
        {game?.ranks.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
      <input value={link} onChange={(e) => pickLink(e.target.value)} placeholder="https://www.youtube.com/watch?v=… ou https://medal.tv/games/…/clips/…" className="w-full rounded-lg border border-line bg-surface p-2.5" />
      {link.trim() && !parsed && <p className="text-sm text-danger">Seuls les liens YouTube et Medal sont acceptés.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm"><span className="hud-label">Début (m:ss)</span>
          <input value={parsed?.provider === "MEDAL" ? "clip entier" : start} onChange={(e) => setStart(e.target.value)} disabled={parsed?.provider === "MEDAL"} className="w-full rounded-lg border border-line bg-surface p-2.5" />
        </label>
        <label className="space-y-1 text-sm"><span className="hud-label">Durée (s)</span>
          <input value={duration} onChange={(e) => setDuration(e.target.value)} inputMode="decimal" className="w-full rounded-lg border border-line bg-surface p-2.5" />
        </label>
        <label className="space-y-1 text-sm"><span className="hud-label">Difficulté : {difficulty}/5</span>
          <input type="range" min={1} max={5} value={difficulty} onChange={(e) => setDifficulty(+e.target.value)} className="w-full" />
        </label>
      </div>
      {!durationOk && <p className="text-sm text-danger">Durée de {CLIP_DURATION_LABEL}{parsed?.provider === "MEDAL" ? " (durée du clip Medal)" : ""}.</p>}
      {parsed && startSec !== null && durationOk && (
        <div className="space-y-1">
          <p className="hud-label">Ce que verront les joueurs ({CLIP_LINK_PROVIDER_LABEL[parsed.provider]})</p>
          <iframe key={`${parsed.videoId}-${startSec}-${durationSec}`} src={clipEmbedUrl(parsed.provider, parsed.videoId, startSec, durationSec)} title="Aperçu" allow="autoplay; encrypted-media; fullscreen" referrerPolicy="strict-origin-when-cross-origin" className="aspect-video w-full rounded-xl bg-black" />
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
