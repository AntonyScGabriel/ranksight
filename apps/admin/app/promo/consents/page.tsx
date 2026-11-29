"use client";

import { useState } from "react";
import { adminFetch } from "@/lib/api";

type Player = { id: string; displayName: string; username: string; email: string | null; status: string };
type PlayerClip = {
  id: string; status: string; createdAt: string; game: string; rank: string; link: boolean;
  consent: boolean; consentSource: "PLAYER" | "ADMIN_RECORDED" | null; review: "PENDING" | "APPROVED" | "REJECTED";
};

const PROOF_TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf"];
const PROOF_MAX = 600 * 1024;
const fmt = (d: string) => new Date(d).toLocaleDateString("fr-FR");

/** Lit un fichier et renvoie son contenu en base64 (sans le préfixe data:) */
function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Lecture du fichier impossible."));
    reader.readAsDataURL(file);
  });
}

/**
 * Accord enregistré pour un joueur : uniquement quand le joueur a réellement donné son accord par écrit (message, email)
 * sans pouvoir cocher la case lui-même. Réservé au fondateur et aux administrateurs. Le joueur est prévenu par email et
 * peut retirer son accord à tout moment depuis « Mes clips ».
 */
export default function PromoConsentsPage() {
  const [q, setQ] = useState("");
  const [players, setPlayers] = useState<Player[]>([]);
  const [player, setPlayer] = useState<Player | null>(null);
  const [clips, setClips] = useState<PlayerClip[]>([]);
  const [clip, setClip] = useState<PlayerClip | null>(null);
  const [agreedAt, setAgreedAt] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const search = async () => {
    setError(null);
    try {
      const r = await adminFetch<{ items: Player[] }>(`/users?q=${encodeURIComponent(q.trim())}`);
      setPlayers(r.items);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const openPlayer = async (p: Player) => {
    setPlayer(p);
    setClip(null);
    try {
      setClips(await adminFetch<PlayerClip[]>(`/promo/players/${p.id}/clips`));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const fileError = file && (!PROOF_TYPES.includes(file.type) ? "PNG, JPEG, WebP ou PDF uniquement." : file.size > PROOF_MAX ? "600 Ko au plus." : null);
  const ready = clip && agreedAt && note.trim().length >= 10 && file && !fileError && confirm && !busy;

  const submit = async () => {
    if (!clip || !file || !player) return;
    setBusy(true);
    setError(null);
    try {
      await adminFetch(`/promo/consents`, {
        method: "POST",
        body: JSON.stringify({
          clipId: clip.id,
          agreedAt: new Date(`${agreedAt}T12:00:00`).toISOString(),
          proofNote: note.trim(),
          proof: { name: file.name, contentType: file.type, base64: await toBase64(file) },
          confirm: true,
        }),
      });
      setNotice(`Accord enregistré pour le clip ${clip.game} de ${player.displayName}. Le joueur est prévenu par email.`);
      setClip(null);
      setNote("");
      setFile(null);
      setConfirm(false);
      setAgreedAt("");
      setClips(await adminFetch<PlayerClip[]>(`/promo/players/${player.id}/clips`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl font-bold">Enregistrer l&apos;accord d&apos;un joueur</h1>
        <p className="text-sm text-muted">
          À utiliser seulement si le joueur vous a <strong>réellement</strong> donné son accord par écrit (message, email) pour un clip précis. Joignez la
          preuve. Le joueur est prévenu par email et peut retirer son accord à tout moment. Réservé au fondateur et aux administrateurs.
        </p>
      </header>

      <div className="flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} placeholder="Pseudo ou email du joueur" className="input max-w-sm" />
        <button onClick={search} disabled={!q.trim()} className="btn-primary">Rechercher</button>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="text-sm text-success">{notice}</p>}

      {players.length > 0 && !player && (
        <ul className="glass divide-y divide-line">
          {players.map((p) => (
            <li key={p.id}>
              <button onClick={() => openPlayer(p)} className="w-full px-4 py-2 text-left text-sm hover:bg-white/5">
                {p.displayName} <span className="text-muted">@{p.username} · {p.email ?? "sans email"} · {p.status}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {player && (
        <section className="space-y-3">
          <div className="flex items-center gap-3">
            <h2 className="font-semibold">Clips de {player.displayName}</h2>
            <button onClick={() => { setPlayer(null); setClips([]); }} className="btn-ghost !py-1 text-xs">Changer de joueur</button>
          </div>
          {clips.length === 0 ? (
            <p className="text-sm text-muted">Aucun clip proposé par ce joueur.</p>
          ) : (
            <ul className="space-y-2">
              {clips.map((c) => (
                <li key={c.id} className={`glass flex items-center justify-between gap-3 p-3 text-sm ${clip?.id === c.id ? "ring-1 ring-violet" : ""}`}>
                  <span>
                    {c.game} · {c.rank} · envoyé le {fmt(c.createdAt)} · {c.status}
                    {c.link && " · lien (non utilisable)"}
                    {c.consent && ` · accord en cours (${c.consentSource === "ADMIN_RECORDED" ? "enregistré par l'équipe" : "coché par le joueur"})`}
                  </span>
                  {!c.consent && !c.link && (
                    <button onClick={() => setClip(c)} className="btn-ghost !py-1 text-xs">Sélectionner</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {clip && player && (
        <section className="glass space-y-3 p-4 text-sm">
          <h2 className="font-semibold">Accord pour le clip {clip.game} · {clip.rank}</h2>
          <label className="block">
            Date à laquelle le joueur a donné son accord
            <input type="date" value={agreedAt} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setAgreedAt(e.target.value)} className="input mt-1 max-w-xs" />
          </label>
          <label className="block">
            Où et comment (au moins 10 caractères)
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} placeholder="Ex. : message privé Discord du 12/11 : « oui tu peux utiliser mon clip Valorant dans tes vidéos »" className="input mt-1" />
          </label>
          <label className="block">
            Preuve (capture ou PDF, 600 Ko au plus)
            <input type="file" accept={PROOF_TYPES.join(",")} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1 block" />
          </label>
          {fileError && <p className="text-danger">{fileError}</p>}
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-1" />
            <span>
              Je confirme que {player.displayName} a réellement donné son accord pour ce clip, dans les conditions de la section 4 bis des CGU, et que la
              preuve jointe est authentique. Cet enregistrement est tracé à mon nom.
            </span>
          </label>
          <button onClick={submit} disabled={!ready} className="btn-primary">{busy ? "Enregistrement…" : "Enregistrer l'accord"}</button>
        </section>
      )}
    </div>
  );
}
