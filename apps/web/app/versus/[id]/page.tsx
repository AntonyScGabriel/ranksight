"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RATING_UNCOUNTED_LABEL, VERSUS_STATUS_LABEL, ratingTier, type FlairDto, type VersusMatchDto, type VersusRoundDto } from "@ranksight/shared";
import { api } from "@/lib/api";
import { useConfirm } from "@/lib/confirm";
import { useSession } from "@/lib/session";
import { useLiveDuel } from "@/lib/versus";
import { Avatar } from "@/components/Header";
import { FlairBadge, TitleText } from "@/components/Flair";
import { errorMessage } from "@/components/AuthForm";
import { LiveRound, TimerBar } from "@/components/LiveRound";
import { PlayerLink } from "@/components/PlayerLink";
import { RankEmblem } from "@/components/RankEmblem";
import { LoginRequired, Panel, Skeleton } from "@/components/States";
import { t } from "@/lib/i18n";

/** Duel en direct : attente de l'adversaire, manches synchronisées avec chrono, révélation des réponses, résultat. */
export default function VersusMatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me, loading } = useSession();
  const router = useRouter();
  const confirm = useConfirm();
  const duel = useLiveDuel(id, !!me);
  const { match, phase } = duel;
  const [error, setError] = useState<string | null>(null);

  const act = async (action: () => Promise<VersusMatchDto | unknown>) => {
    setError(null);
    try {
      const r = await action();
      if (r && typeof r === "object" && "status" in r) duel.apply(r as VersusMatchDto);
      else duel.load();
    } catch (e) {
      setError(errorMessage(e));
      duel.load();
    }
  };

  if (loading) return <Skeleton />;
  if (!me) return <LoginRequired next={`/versus/${id}`} text={t("Connecte-toi pour rejoindre ce duel.")} />;
  if (duel.missing) return <Panel title={t("Duel introuvable")} text={t("Ce duel n'existe pas ou ne te concerne pas.")}><Link href="/versus" className="btn-ghost mx-auto w-fit">{t("Mes duels")}</Link></Panel>;
  if (!match) return <Skeleton />;

  const opp = match.opponent;
  const lastRound = match.details.at(-1);

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link href="/versus" className="text-sm text-muted hover:text-ink">{t("← Duels")}</Link>
        {match.status === "ACTIVE" && (
          <button
            onClick={async () => {
              const ok = await confirm({ title: t("Abandonner le duel ?"), message: t("{0} remportera la victoire.", opp?.displayName ?? t("Ton adversaire")), confirmLabel: t("Abandonner"), danger: true });
              if (ok !== false) void act(() => api.forfeitVersus(id));
            }}
            className="text-sm text-muted hover:text-danger"
          >
            {t("Abandonner")}
          </button>
        )}
      </div>

      <Scoreboard match={match} />
      {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}

      {phase === "waiting" && (
        <div className="glass space-y-4 p-8 text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-violet border-t-transparent" aria-hidden />
          <p className="font-display text-xl font-semibold">
            {match.status === "OPEN" ? t("Recherche d'un adversaire…") : t("En attente de {0}…", opp?.displayName ?? t("ton ami"))}
          </p>
          <p className="text-sm text-muted">
            {match.status === "OPEN"
              ? t("Le duel démarre dès qu'un autre joueur lance une recherche. Reste sur cette page.")
              : t("Ton ami a reçu l'invitation. Le duel démarre dès qu'il accepte. Reste sur cette page.")}
          </p>
          <button onClick={() => act(async () => { await api.cancelVersus(id); router.push("/versus"); })} className="btn-ghost mx-auto">
            {t("Annuler")}
          </button>
        </div>
      )}

      {phase === "invited" && (
        <div className="glass space-y-4 p-8 text-center">
          <p className="font-display text-xl font-semibold">{opp?.displayName} {t("te défie")}{match.game ? ` sur ${match.game.name}` : ""} !</p>
          <p className="text-sm text-muted">{t("5 clips, 30 secondes par manche (plus pour un clip long), en même temps que ton adversaire.")}</p>
          <div className="flex justify-center gap-3">
            <button onClick={() => act(() => api.acceptVersus(id))} className="btn-primary">{t("Accepter et jouer")}</button>
            <button onClick={() => act(async () => { await api.declineVersus(id); router.push("/versus"); })} className="btn-ghost">{t("Refuser")}</button>
          </div>
        </div>
      )}

      {phase === "countdown" && (
        <div className="space-y-6">
          {lastRound && <RoundReveal round={lastRound} opponentName={opp?.displayName ?? t("Adversaire")} />}
          <div className="glass p-8 text-center">
            <p className="hud-label">{match.live!.round === 1 ? t("Le duel commence") : t("Manche {0}/{1}", match.live!.round, match.rounds)}</p>
            <p className="font-display text-6xl font-bold text-neon" aria-live="polite">{duel.secondsLeft}</p>
          </div>
        </div>
      )}

      {phase === "playing" && (duel.clip ? (
        <LiveRound
          key={duel.clip.playToken}
          clip={duel.clip}
          secondsLeft={duel.secondsLeft}
          progress={duel.roundProgress}
          onSubmitted={() => duel.markSubmitted(duel.clip!.position)}
          onClosed={duel.load}
        />
      ) : (
        <Skeleton className="h-96" />
      ))}

      {(phase === "answered" || phase === "timeout") && match.live && (
        <div className="glass space-y-3 p-8 text-center">
          <p className="font-display text-xl font-semibold">
            {phase === "timeout" && !match.live.answered ? t("Temps écoulé !") : t("Réponse envoyée")}
          </p>
          <p className="text-sm text-muted">
            {match.live.opponentAnswered ? t("{0} a répondu aussi.", opp?.displayName) : t("{0} réfléchit encore…", opp?.displayName)}
            {phase === "answered" && t(" Fin de la manche dans {0} s au plus tard.", duel.secondsLeft)}
          </p>
          <TimerBar progress={duel.roundProgress} />
        </div>
      )}

      {phase === "over" && <FinalResult match={match} />}
    </section>
  );
}

/** Tableau des scores : les deux joueurs, la manche en cours ou le statut. */
function Scoreboard({ match }: { match: VersusMatchDto }) {
  const opp = match.opponent;
  const result = match.result === "me" ? t("Victoire !") : match.result === "opponent" ? t("Défaite") : match.result === "draw" ? t("Égalité") : null;
  return (
    <div className="glass flex items-center justify-between gap-4 p-5">
      <Side name={t("Toi")} avatar={match.me.avatarUrl} display={match.me.displayName} score={match.me.score} flair={match.me.flair} />
      <div className="text-center">
        <p className="text-xs text-muted">{match.game?.name ?? t("Tous les jeux")}</p>
        <p className="font-display text-2xl font-bold">{result ?? (match.live ? t("Manche {0}/{1}", match.live.round, match.rounds) : "VS")}</p>
        <p className="text-xs text-muted">{match.forfeit ? t("Abandon") : t(VERSUS_STATUS_LABEL[match.status])}</p>
      </div>
      {opp ? (
        <Side id={opp.id} name={opp.displayName} avatar={opp.avatarUrl} display={opp.displayName} score={opp.score} flair={opp.flair} />
      ) : (
        <div className="w-28 text-center text-sm text-muted">?</div>
      )}
    </div>
  );
}

function Side({
  id, name, avatar, display, score, flair,
}: { id?: string; name: string; avatar: string | null; display: string; score: number; flair: FlairDto }) {
  const content = (
    <div className="flex w-28 flex-col items-center gap-1 text-center">
      <Avatar name={display} url={avatar} size={48} frame={flair.frame} />
      <p className="flex max-w-full items-center gap-1 truncate text-sm font-medium">{name}<FlairBadge flair={flair} size={11} /></p>
      {flair.title && <TitleText title={flair.title} className="max-w-full truncate !text-[10px]" />}
      <p className="font-display text-2xl font-bold">{score}</p>
    </div>
  );
  return id ? <PlayerLink id={id}>{content}</PlayerLink> : content;
}

/** Révélation de la manche qui vient de se terminer : rang réel et réponses des deux joueurs. */
function RoundReveal({ round, opponentName }: { round: VersusRoundDto; opponentName: string }) {
  const answer = (a: VersusRoundDto["me"], who: string) => (
    <div className="flex flex-col items-center gap-1 text-center">
      <p className="hud-label">{who}</p>
      {a ? <RankEmblem rank={a.rank} size={48} /> : <div className="grid h-12 w-12 place-items-center text-2xl text-muted">—</div>}
      <p className="text-sm">{a ? a.rank.name : t("Pas de réponse")}</p>
      <p className={`font-display text-lg font-bold ${a && a.score > 0 ? "text-success" : "text-muted"}`}>+{a?.score ?? 0}</p>
    </div>
  );
  return (
    <div className="glass grid grid-cols-3 items-center gap-4 p-6">
      {answer(round.me, t("Toi"))}
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="hud-label">{t("Manche")} {round.position} {t("· rang réel")}</p>
        <RankEmblem rank={round.correctRank} size={72} />
        <p className="font-display text-lg font-bold" style={{ color: round.correctRank.color }}>{round.correctRank.name}</p>
      </div>
      {answer(round.opponent, opponentName)}
    </div>
  );
}

/** Fin du duel : résultat et détail manche par manche. */
function FinalResult({ match }: { match: VersusMatchDto }) {
  const opp = match.opponent;
  if (match.status !== "FINISHED") {
    const text = match.status === "DECLINED" ? t("{0} a refusé le duel.", opp?.displayName ?? t("Ton ami")) : match.status === "EXPIRED" ? t("Personne n'a rejoint ce duel à temps.") : t("Ce duel a été annulé.");
    return (
      <Panel title={t(VERSUS_STATUS_LABEL[match.status])} text={text}>
        <Link href="/versus" className="btn-primary mx-auto w-fit">{t("Lancer un autre duel")}</Link>
      </Panel>
    );
  }
  return (
    <div className="space-y-6">
      {match.rating && (
        <Link href="/ranked" className="glass flex flex-wrap items-center justify-center gap-x-3 gap-y-1 p-4 text-sm transition hover:border-violet">
          <span className="hud-label">{t("Classement compétitif")}{match.rating.scope !== "global" && match.game ? ` · ${match.game.name}` : ""}</span>
          {match.rating.counted ? (
            <span>
              <span className={match.rating.delta > 0 ? "text-success" : match.rating.delta < 0 ? "text-danger" : "text-muted"}>
                {match.rating.delta > 0 ? "+" : ""}{match.rating.delta} {t("point")}{Math.abs(match.rating.delta) > 1 ? "s" : ""}
              </span>{" "}
              · <span className="font-display text-lg font-bold">{match.rating.after}</span>{" "}
              <span style={{ color: ratingTier(match.rating.after).color }}>{t(ratingTier(match.rating.after).name)}</span>
            </span>
          ) : (
            <span className="text-muted">{t(RATING_UNCOUNTED_LABEL[match.rating.reason ?? "PAIR_LIMIT"])}</span>
          )}
        </Link>
      )}
      {match.forfeit && (
        <p className="text-center text-sm text-muted">
          {match.result === "me" ? t("{0} a abandonné.", opp?.displayName) : t("Tu as abandonné ce duel.")}
        </p>
      )}
      {match.details.length > 0 && (
        <div className="glass overflow-x-auto p-6">
          <h2 className="mb-3 font-display text-lg font-semibold">{t("Manche par manche")}</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-muted">
              <tr><th className="py-1 font-normal">#</th><th className="font-normal">{t("Rang réel")}</th><th className="font-normal">{t("Toi")}</th><th className="font-normal">{opp?.displayName ?? t("Adversaire")}</th></tr>
            </thead>
            <tbody>
              {match.details.map((d) => (
                <tr key={d.position} className="border-t border-line/60">
                  <td className="py-2">{d.position}</td>
                  <td>
                    <span className="flex items-center gap-2 font-semibold" style={{ color: d.correctRank.color }}>
                      <RankEmblem rank={d.correctRank} size={24} /> {d.correctRank.name}
                    </span>
                    <span className="text-xs text-muted">{d.game.name}</span>
                  </td>
                  <td>{d.me ? t("{0} · {1} pts", d.me.rank.name, d.me.score) : "—"}</td>
                  <td>{d.opponent ? t("{0} · {1} pts", d.opponent.rank.name, d.opponent.score) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="text-center">
        <Link href="/versus" className="btn-primary">{t("Nouveau duel")}</Link>
      </div>
    </div>
  );
}
