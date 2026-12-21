"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CLIP_DURATION_LABEL, CLIP_LINK_PROVIDER_LABEL, CLIP_MAX_BYTES, CLIP_MAX_MB, CLIP_MAX_SEC, CLIP_MIN_SEC, clipDurationOk, clipEmbedUrl, formatClipClock, parseClipClock, parseClipLink,
  GAME_PLATFORMS, InGamePseudo, PLATFORM_LABEL, REGION_LABEL, REGIONS, firstIssue,
  type GameDto, type GameSlug, type Platform, type Region, type ScoutInvitationDto,
} from "@ranksight/shared";
import { api, ApiError, uploadToSignedUrl, videoDuration } from "@/lib/api";
import { useSession } from "@/lib/session";
import { LoginRequired, Skeleton } from "@/components/States";
import { t } from "@/lib/i18n";


export default function SubmitPage() {
  const { me, loading } = useSession();
  const [games, setGames] = useState<GameDto[]>([]);
  const [gameId, setGameId] = useState("");
  const [rankId, setRankId] = useState("");
  const [inGamePseudo, setInGamePseudo] = useState("");
  const [pseudoError, setPseudoError] = useState<string | null>(null);
  const [platform, setPlatform] = useState<Platform | "">("");
  const [region, setRegion] = useState<Region | "">("");
  const [file, setFile] = useState<File | null>(null);
  // Fichier envoyé, ou lien YouTube / Medal (rien n'est téléchargé : la vidéo est lue avec leur lecteur intégré)
  const [source, setSource] = useState<"FILE" | "LINK">("FILE");
  const [link, setLink] = useState("");
  const [start, setStart] = useState("");
  const [length, setLength] = useState("20");
  const [proofUrl, setProofUrl] = useState("");
  const [note, setNote] = useState("");
  const [rights, setRights] = useState(false);
  // Accord facultatif à la promotion sur les réseaux sociaux (décoché par défaut, proposé une fois les conditions validées)
  const [promoTerms, setPromoTerms] = useState<{ enabled: boolean; label: string } | null>(null);
  const [promoConsent, setPromoConsent] = useState(false);
  const [progress, setProgress] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // Lien d'invitation reçu après une demande d'accord de RankSight (clip repéré sur Twitch ou Reddit)
  const [invitationCode, setInvitationCode] = useState<string | null>(null);
  const [invitation, setInvitation] = useState<ScoutInvitationDto | null>(null);
  const [invitationError, setInvitationError] = useState<string | null>(null);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("invitation");
    api.games()
      .then(async (list) => {
        setGames(list);
        if (!code) return;
        // Jeu de l'invitation choisi d'office
        const inv = await api.scoutInvitation(code).catch(() => null);
        setInvitationCode(code);
        setInvitation(inv);
        if (!inv) setInvitationError(t("Cette invitation n'est plus valable. Tu peux quand même proposer ton clip."));
        else if (list.some((g) => g.id === inv.game.id)) setGameId((current) => current || inv.game.id);
      })
      .catch(() => setError(t("Impossible de charger la liste des jeux.")));
    api.promoTerms().then(setPromoTerms).catch(() => setPromoTerms(null));
  }, []);

  const game = games.find((g) => g.id === gameId);
  const parsedLink = link.trim() ? parseClipLink(link) : null;
  const startSec = parseClipClock(start) ?? parsedLink?.startSec ?? 0;
  const lengthSec = Number(length);
  const lengthOk = Number.isFinite(lengthSec) && clipDurationOk(lengthSec);
  const startOk = !start.trim() || parseClipClock(start) !== null;
  const hasVideo = source === "FILE" ? !!file : !!parsedLink && lengthOk && startOk;
  const platforms = game ? GAME_PLATFORMS[game.slug as GameSlug] ?? [] : [];

  const chooseGame = (id: string) => {
    setGameId(id);
    setRankId("");
    setPlatform("");
    // Pré-remplit avec le dernier pseudo en jeu utilisé pour ce jeu (modifiable)
    const slug = games.find((g) => g.id === id)?.slug;
    const last = me?.inGamePseudos.find((p) => p.game.slug === slug)?.inGamePseudo;
    if (last && !inGamePseudo.trim()) setInGamePseudo(last);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pseudo = InGamePseudo.safeParse(inGamePseudo);
    if (!pseudo.success) return setPseudoError(firstIssue(pseudo.error));
    if (!hasVideo || !game || !rankId || !rights) return;
    setError(null);
    if (source === "LINK") return submitLink(pseudo.data);
    if (!file) return;
    if (!["video/mp4", "video/webm"].includes(file.type)) return setError(t("Formats acceptés : MP4 ou WebM."));
    if (file.size > CLIP_MAX_BYTES) return setError(t("La vidéo dépasse {0} Mo.", CLIP_MAX_MB));
    let durationSec: number;
    try {
      durationSec = await videoDuration(file);
    } catch {
      return setError(t("Cette vidéo ne peut pas être lue."));
    }
    if (!clipDurationOk(durationSec)) return setError(t("Le clip doit durer de {0}.", t(CLIP_DURATION_LABEL)));

    setSending(true);
    try {
      const { key, url } = await api.uploadUrl(file.type, file.size);
      await uploadToSignedUrl(url, file, setProgress);
      await api.submitClip({
        gameId: game.id,
        rankId,
        inGamePseudo: pseudo.data,
        platform: platform || (platforms.length === 1 ? platforms[0] : undefined),
        region: region || undefined,
        storageKey: key,
        durationSec,
        proofUrl: proofUrl.trim() || undefined,
        note: note.trim() || undefined,
        ownsRights: true,
        invitation: invitation && gameId === invitation.game.id ? invitationCode ?? undefined : undefined,
        promoConsent: promoTerms?.enabled ? promoConsent : undefined,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : t("L'envoi a échoué, réessaie."));
    } finally {
      setSending(false);
    }
  };

  const submitLink = async (pseudo: string) => {
    if (!parsedLink || !game) return setError(t("Seuls les liens YouTube, Medal et TikTok sont acceptés."));
    setSending(true);
    try {
      await api.submitClip({
        gameId: game.id,
        rankId,
        inGamePseudo: pseudo,
        platform: platform || (platforms.length === 1 ? platforms[0] : undefined),
        region: region || undefined,
        link: link.trim(),
        startSec: parsedLink.provider === "YOUTUBE" ? startSec : undefined,
        durationSec: lengthSec,
        proofUrl: proofUrl.trim() || undefined,
        note: note.trim() || undefined,
        ownsRights: true,
        invitation: invitation && gameId === invitation.game.id ? invitationCode ?? undefined : undefined,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : t("L'envoi a échoué, réessaie."));
    } finally {
      setSending(false);
    }
  };

  if (loading) return <Skeleton />;
  if (!me) return <LoginRequired next={invitationCode ? `/submit?invitation=${encodeURIComponent(invitationCode)}` : "/submit"} text={t("Connecte-toi pour proposer un clip.")} />;

  if (done) {
    return (
      <div className="glass animate-rise mx-auto max-w-md space-y-4 p-8 text-center">
        <h1 className="font-display text-2xl font-bold">{t("Clip envoyé")}</h1>
        <p className="text-muted">{t("Il est en attente de validation. Tu peux suivre son statut dans « Mes clips ».")}</p>
        <div className="flex justify-center gap-3">
          <Link href="/my-clips" className="btn-primary">{t("Mes clips")}</Link>
          <button onClick={() => { setDone(false); setFile(null); setLink(""); setStart(""); setProgress(0); setNote(""); setProofUrl(""); setRights(false); }} className="btn-ghost">{t("En proposer un autre")}</button>
        </div>
      </div>
    );
  }

  return (
    <section className="mx-auto max-w-xl space-y-6">
      <header>
        <h1 className="font-display text-3xl font-bold">{t("Proposer un clip")}</h1>
        <p className="mt-1 text-muted">{t("Ton clip sera vérifié avant d'être proposé aux autres joueurs.")}</p>
      </header>

      {invitation && (
        <div className="glass space-y-1 border border-violet/40 p-4 text-sm">
          <p className="font-semibold">{t("Merci d'avoir répondu à notre invitation !")}</p>
          <p className="text-muted">
            {t("Clip concerné :")} <a href={invitation.url} target="_blank" rel="noreferrer" className="underline">{invitation.title}</a> ({invitation.game.name}{t("). Envoie la vidéo en fichier, ou avec un lien YouTube ou Medal, et indique ton vrai rang. Tu pourras la retirer quand tu veux depuis « Mes clips ».")}
          </p>
        </div>
      )}
      {invitationError && <p className="text-sm text-muted">{invitationError}</p>}

      <form onSubmit={submit} className="glass space-y-4 p-6">
        <Field label={t("Jeu")}>
          <select value={gameId} onChange={(e) => chooseGame(e.target.value)} required className="input">
            <option value="">{t("Choisir un jeu")}</option>
            {games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Field>
        <div role="radiogroup" aria-label={t("Source de la vidéo")} className="grid grid-cols-2 gap-2">
          {(["FILE", "LINK"] as const).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={source === s} onClick={() => { setSource(s); setError(null); }}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold transition ${source === s ? "border-violet bg-violet/15" : "border-line bg-surface hover:border-violet/60"}`}>
              {s === "FILE" ? t("Fichier vidéo") : t("Lien YouTube, Medal ou TikTok")}
            </button>
          ))}
        </div>
        {source === "FILE" ? (
          <Field label={t("Clip vidéo (MP4 ou WebM, {0}, {1} Mo max)", t(CLIP_DURATION_LABEL), CLIP_MAX_MB)}>
            <input type="file" accept="video/mp4,video/webm" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm text-muted file:mr-4 file:rounded-lg file:border-0 file:bg-violet file:px-4 file:py-2 file:text-white" />
          </Field>
        ) : (
          <div className="space-y-4">
            <Field label={t("Lien de la vidéo")}>
              <input type="url" value={link} onChange={(e) => { setLink(e.target.value); setError(null); }} required placeholder="https://www.youtube.com/watch?v=… ou https://medal.tv/clip/…" className={`input ${link.trim() && !parsedLink ? "border-danger" : ""}`} />
              {link.trim() && !parsedLink ? (
                <span className="block text-xs text-danger">{t("Seuls les liens YouTube, Medal et TikTok sont acceptés.")}</span>
              ) : (
                <span className="block text-xs text-muted">
                  {t("La vidéo n'est pas copiée : elle est lue depuis")} {parsedLink ? t(CLIP_LINK_PROVIDER_LABEL[parsedLink.provider]) : t("YouTube, Medal ou TikTok")}.
                </span>
              )}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              {parsedLink?.provider !== "MEDAL" && (
                <Field label={t("Début du passage (min:s)")}>
                  <input value={start} onChange={(e) => setStart(e.target.value)} placeholder={formatClipClock(parsedLink?.startSec ?? 0)} className={`input ${startOk ? "" : "border-danger"}`} />
                </Field>
              )}
              <Field label={parsedLink?.provider === "MEDAL" ? t("Durée du clip (secondes)") : t("Durée du passage (secondes)")}>
                <input type="number" min={CLIP_MIN_SEC} max={CLIP_MAX_SEC} value={length} onChange={(e) => setLength(e.target.value)} className={`input ${lengthOk ? "" : "border-danger"}`} />
              </Field>
            </div>
            {parsedLink && lengthOk && startOk && (
              <div className="space-y-1.5">
                <span className="hud-label">{t("Aperçu : ce que verront les joueurs")}</span>
                <iframe
                  key={`${parsedLink.videoId}-${startSec}-${lengthSec}`}
                  src={clipEmbedUrl(parsedLink.provider, parsedLink.videoId, startSec, lengthSec)}
                  title={t("Aperçu du clip")}
                  allow="autoplay; encrypted-media; fullscreen"
                  referrerPolicy="strict-origin-when-cross-origin"
                  className="aspect-video w-full rounded-xl bg-black"
                />
              </div>
            )}
          </div>
        )}
        <Field label={t("Pseudo en jeu *")}>
          <input
            value={inGamePseudo}
            onChange={(e) => { setInGamePseudo(e.target.value); setPseudoError(null); }}
            onBlur={() => inGamePseudo && setPseudoError(InGamePseudo.safeParse(inGamePseudo).success ? null : firstIssue(InGamePseudo.safeParse(inGamePseudo).error!))}
            required
            maxLength={32}
            placeholder={t("Ex. Player123#EUW")}
            aria-invalid={!!pseudoError}
            className={`input ${pseudoError ? "border-danger" : ""}`}
          />
          {pseudoError ? (
            <span className="block text-xs text-danger">{pseudoError}</span>
          ) : (
            <span className="block text-xs text-muted">
              {t("Le pseudo du joueur dans la partie (Riot ID, nom Steam, Epic…). Il n'est montré aux joueurs qu'après leur réponse. Ton pseudo RankGuess (")}{me.displayName}{t(") reste distinct.")}
            </span>
          )}
        </Field>
        <Field label={t("Rang réel du joueur")}>
          <select value={rankId} onChange={(e) => setRankId(e.target.value)} required disabled={!game} className="input">
            <option value="">{game ? t("Choisir un rang") : t("Choisis d'abord un jeu")}</option>
            {game?.ranks.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Plateforme (facultatif)")}>
            <select value={platform} onChange={(e) => setPlatform(e.target.value as Platform | "")} disabled={platforms.length < 2} className="input">
              <option value="">{platforms.length === 1 ? t(PLATFORM_LABEL[platforms[0]]) : t("Non précisée")}</option>
              {platforms.length > 1 && platforms.map((p) => <option key={p} value={p}>{t(PLATFORM_LABEL[p])}</option>)}
            </select>
          </Field>
          <Field label={t("Région (facultatif)")}>
            <select value={region} onChange={(e) => setRegion(e.target.value as Region | "")} className="input">
              <option value="">{t("Non précisée")}</option>
              {REGIONS.map((r) => <option key={r} value={r}>{t(REGION_LABEL[r])}</option>)}
            </select>
          </Field>
        </div>
        <Field label={t("Preuve du rang (facultatif)")}>
          <input type="url" value={proofUrl} onChange={(e) => setProofUrl(e.target.value)} placeholder={t("Lien vers ton profil tracker ou l'historique de la partie")} className="input" />
        </Field>
        <Field label={t("Contexte (facultatif)")}>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={3} placeholder={t("Mode de jeu, saison, ce qu'il faut savoir sur ce clip…")} className="input" />
        </Field>
        <ul className="list-inside list-disc space-y-1 text-xs text-muted">
          <li>{t("Le pseudo, le rang et les indices de classement ne doivent pas être visibles.")}</li>
          {source === "LINK" && <li>{t("Pour un lien : ni le titre, ni la description, ni la chaîne de la vidéo ne doivent révéler le rang.")}</li>}
          <li>{t("Pas de contenu choquant ni de propos offensants.")}</li>
        </ul>
        <label className="flex items-start gap-2 text-sm text-muted">
          <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} className="mt-1" />
          {t("Je suis l'auteur de ce clip ou j'ai l'accord de son auteur pour le publier.")}
        </label>
        {promoTerms?.enabled && source === "FILE" && (
          <label className="flex items-start gap-2 text-sm text-muted">
            <input type="checkbox" checked={promoConsent} onChange={(e) => setPromoConsent(e.target.checked)} className="mt-1" />
            <span>
              {t("Facultatif :")} {promoTerms.label}{" "}
              <Link href="/legal/cgu" target="_blank" className="underline">{t("Conditions (section 4 bis)")}</Link>
            </span>
          </label>
        )}
        {sending && progress > 0 && (
          <div className="h-2 rounded-full bg-white/5"><div className="h-full rounded-full bg-neon transition-[width]" style={{ width: `${progress * 100}%` }} /></div>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
        <button disabled={!hasVideo || !rankId || !inGamePseudo.trim() || !rights || sending} className="btn-primary w-full">{sending ? t("Envoi en cours…") : t("Envoyer le clip")}</button>
      </form>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="hud-label">{label}</span>
      {children}
    </label>
  );
}
