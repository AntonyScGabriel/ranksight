"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { GAME_NAMES, GAME_SLUGS, scoreTable, type GameSlug, type TryOverviewDto, type TryResultDto } from "@ranksight/shared";
import { api, media } from "@/lib/api";
import { useSession } from "@/lib/session";
import { ClipPlayer } from "@/components/ClipPlayer";
import { RankPicker } from "@/components/RankPicker";
import { ErrorPanel, Panel, Skeleton } from "@/components/States";
import { errorMessage } from "@/components/AuthForm";

const VERDICT: Record<number, [string, string]> = { 0: ["EXACT !", "text-success"], 1: ["PRESQUE", "text-neon"], 2: ["PAS LOIN", "text-violet-soft"] };

/**
 * Essai sans compte : les défis du jour d'hier d'un jeu, jouables sans s'inscrire. Rien n'est enregistré ; à la fin,
 * invitation à créer un compte pour jouer les défis d'aujourd'hui et garder ses scores.
 */
export default function TryPage({ params }: { params: Promise<{ game: string }> }) {
  const { game } = use(params);
  const { me } = useSession();
  const [data, setData] = useState<TryOverviewDto | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [rankId, setRankId] = useState<string | null>(null);
  const [result, setResult] = useState<TryResultDto | null>(null);
  const [total, setTotal] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onWatched = useCallback(() => undefined, []);
  const valid = (GAME_SLUGS as readonly string[]).includes(game);

  useEffect(() => {
    if (!valid) return;
    api.tryClips(game).then(setData, () => setFailed(true));
  }, [game, valid]);

  if (!valid) return <Panel title="Jeu introuvable"><Link href="/essai" className="btn-primary">Choisir un jeu</Link></Panel>;
  if (failed) return <ErrorPanel retry={() => { setFailed(false); api.tryClips(game).then(setData, () => setFailed(true)); }} />;
  if (!data) return <Skeleton className="h-96" />;

  const name = GAME_NAMES[game as GameSlug];
  const clip = data.clips[index];
  const signup = me ? { href: `/play/daily/${game}`, label: `Jouer les défis ${name} d'aujourd'hui` } : { href: "/signup", label: "Créer mon compte gratuit" };

  if (!data.clips.length) {
    return (
      <Panel title={`Pas encore d'essai ${name}`} text="Aucun défi d'hier à rejouer pour ce jeu. Crée ton compte pour jouer les défis d'aujourd'hui.">
        <Link href={signup.href} className="btn-primary">{signup.label}</Link>
      </Panel>
    );
  }

  if (!clip) {
    const max = data.clips.length * scoreTable()[0];
    return (
      <Panel title={`${total} / ${max} points`} text={`Tu as joué les ${data.clips.length} défis ${name} d'hier. Ceux d'aujourd'hui t'attendent : crée ton compte gratuit pour les jouer, garder tes scores et défier tes amis.`}>
        <div className="flex flex-col gap-2">
          <Link href={signup.href} className="btn-primary">{signup.label}</Link>
          <Link href="/essai" className="btn-ghost justify-center">Essayer un autre jeu</Link>
        </div>
      </Panel>
    );
  }

  const submit = async () => {
    if (!rankId) return;
    setPending(true);
    setError(null);
    try {
      const r = await api.tryAnswer(clip.id, rankId);
      setResult(r);
      setTotal((t) => t + r.score);
    } catch (e) {
      setError(errorMessage(e, "Ta réponse n'a pas pu être envoyée, réessaie."));
    } finally {
      setPending(false);
    }
  };

  const next = () => {
    setIndex((i) => i + 1);
    setRankId(null);
    setResult(null);
  };

  const [label, color] = result ? (VERDICT[result.distance] ?? ["RATÉ", "text-danger"]) : ["", ""];
  const maxPct = result ? Math.max(1, ...Object.values(result.communityDistribution)) : 1;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="hud-label">Essai sans compte · défis {name} d&apos;hier</p>
          <h1 className="font-display text-3xl font-bold">Défi {index + 1} / {data.clips.length}</h1>
        </div>
        <p className="text-sm text-muted">
          Rien n&apos;est enregistré. <Link href="/signup" className="text-ink underline">Crée ton compte</Link> pour jouer les défis du jour.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-3">
          <p className="hud-label">{name} · {Math.round(clip.durationSec)} s</p>
          <ClipPlayer key={clip.id} src={media(clip.videoUrl)} poster={clip.posterUrl ? media(clip.posterUrl) : null} onWatched={onWatched} kind={clip.videoKind} durationSec={clip.durationSec} />
        </div>

        {result ? (
          <div className="glass animate-rise space-y-5 p-6">
            <div>
              <p className={`font-display text-3xl font-bold ${color}`}>{label}</p>
              <p className="text-sm text-muted">
                Rang réel : <span className="font-semibold text-ink">{result.correctRank.name}</span> · ta réponse : {result.guessedRank.name} ·{" "}
                <span className="font-semibold text-ink">+{result.score} pts</span>
              </p>
            </div>
            {Object.keys(result.communityDistribution).length > 0 && (
              <div>
                <p className="hud-label mb-2">Réponses des joueurs</p>
                <ul className="space-y-1">
                  {clip.ranks.map((r) => {
                    const pct = result.communityDistribution[r.id] ?? 0;
                    return (
                      <li key={r.id} className="flex items-center gap-2 text-xs">
                        <span className="w-28 truncate">{r.name}</span>
                        <span className="h-2 flex-1 rounded-full bg-white/5">
                          <span className={`block h-full rounded-full ${r.id === result.correctRank.id ? "bg-success" : "bg-violet/60"}`} style={{ width: `${(pct / maxPct) * 100}%` }} />
                        </span>
                        <span className="w-10 text-right text-muted">{pct} %</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <button onClick={next} className="btn-primary w-full">{index + 1 < data.clips.length ? "Défi suivant" : "Voir mon score"}</button>
          </div>
        ) : (
          <div className="glass space-y-5 p-6">
            <div>
              <h2 className="font-display text-2xl font-bold">Quel est son rang&nbsp;?</h2>
              <p className="text-sm text-muted">
                {scoreTable().map((pts, d) => (d === 0 ? `Rang exact : ${pts} pts` : `${d} rang${d > 1 ? "s" : ""} d'écart : ${pts}`)).join(" · ")} · au-delà : 0
              </p>
            </div>
            <RankPicker ranks={clip.ranks} value={rankId} onChange={setRankId} disabled={pending} />
            {error && <p className="text-sm text-danger">{error}</p>}
            <button onClick={submit} disabled={!rankId || pending} className="btn-primary w-full">{pending ? "Validation…" : "Valider"}</button>
          </div>
        )}
      </div>
    </div>
  );
}
