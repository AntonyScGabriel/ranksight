"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DECIDED_BY_LABEL, IMPOSTOR_MIN_PLAYERS, IMPOSTOR_RULES, ROOM_MIN_PLAYERS, ROOM_RULES, SUDDEN_DEATH_RULES, TEAM_COLORS, TEAM_NAMES, TEAM_RULES, ROOM_MODE_LABEL, ROOM_VISIBILITY_LABEL, formatRoomCode, type RoomDto, type RoomPlayerDto, type RoomRoundDto, type UserSummaryDto,
} from "@ranksight/shared";
import { api } from "@/lib/api";
import { useConfirm } from "@/lib/confirm";
import { useLiveRoom } from "@/lib/rooms";
import { useSession } from "@/lib/session";
import { Avatar } from "@/components/Header";
import { errorMessage } from "@/components/AuthForm";
import { FlairBadge } from "@/components/Flair";
import { GameChat } from "@/components/GameChat";
import { IdleGuard } from "@/components/IdleGuard";
import { LiveRound, TimerBar } from "@/components/LiveRound";
import { PlayerLink } from "@/components/PlayerLink";
import { RankEmblem } from "@/components/RankEmblem";
import { LoginRequired, Panel, Skeleton } from "@/components/States";
import { VipBadge } from "@/components/VipBadge";
import { t as tr, BASE_PATH } from "@/lib/i18n";

/** Salon (public ou privé) : salle d'attente (code, joueurs, invitations), manches synchronisées, révélations, classement final, revanche. */
export default function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me, loading } = useSession();
  const router = useRouter();
  const confirm = useConfirm();
  const live = useLiveRoom(id, !!me);
  const { room, phase } = live;
  const [error, setError] = useState<string | null>(null);

  const act = async (action: () => Promise<RoomDto | unknown>) => {
    setError(null);
    try {
      const r = await action();
      if (r && typeof r === "object" && "players" in r) live.apply(r as RoomDto);
      else live.load();
    } catch (e) {
      setError(errorMessage(e));
      live.load();
    }
  };

  const leave = async () => {
    if (!room) return;
    const playing = room.status === "ACTIVE";
    const ok = await confirm({
      title: playing ? tr("Quitter la partie ?") : tr("Quitter le salon ?"),
      message: playing ? tr("Tu gardes tes points, mais tu ne pourras plus répondre ni revenir dans la partie.") : tr("Tu pourras revenir avec le code tant que la partie n'a pas commencé."),
      confirmLabel: tr("Quitter"),
      danger: true,
    });
    if (ok === false) return;
    await act(async () => {
      await api.leaveRoom(id);
      if (!playing) router.push("/rooms");
    });
  };

  const markActive = useCallback(() => {
    void api.roomActive(id).catch(() => undefined);
  }, [id]);
  const markAway = useCallback(() => {
    void api.roomInactive(id).catch(() => undefined);
  }, [id]);
  const leaveIdle = useCallback(() => {
    void api.leaveRoom(id).catch(() => undefined).finally(() => router.push("/rooms?inactif=1"));
  }, [id, router]);

  if (loading) return <Skeleton />;
  if (!me) return <LoginRequired next={`/rooms/${id}`} text={tr("Connecte-toi pour rejoindre ce salon. Pas besoin d'être VIP.")} />;
  if (live.missing) return <Panel title={tr("Salon introuvable")} text={tr("Ce salon n'existe pas ou tu n'en fais pas partie.")}><Link href="/rooms" className="btn-ghost mx-auto w-fit">{tr("Salons")}</Link></Panel>;
  if (!room) return <Skeleton />;

  const lastRound = room.details.at(-1);
  const canLeave = (room.status === "LOBBY" || room.status === "ACTIVE") && !room.left;

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        {room.tournamentId
          ? <Link href={`/tournaments/${room.tournamentId}`} className="text-sm text-muted hover:text-ink">{tr("← Tournoi")}</Link>
          : <Link href="/rooms" className="text-sm text-muted hover:text-ink">{tr("← Salons")}</Link>}
        {canLeave && <button onClick={leave} className="text-sm text-muted hover:text-danger">{tr("Quitter")}</button>}
      </div>
      {live.offline && <p role="status" className="text-center text-sm text-warn">{tr("Connexion perdue : reconnexion en cours…")}</p>}
      {live.hostNotice && (
        <div role="status" data-testid="host-lost" className="glass flex flex-wrap items-center justify-between gap-3 border-warn/60 p-4 text-sm">
          <p className="text-warn">{live.hostNotice}</p>
          <button onClick={live.dismissHostNotice} className="btn-ghost !py-1.5 text-sm">{tr("J'ai compris")}</button>
        </div>
      )}
      {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}

      {phase === "lobby" && <Lobby room={room} meId={me.id} act={act} />}
      {/* Joueur inactif trop longtemps en salle d'attente : alerte, puis départ du salon (hors tournoi) */}
      {phase === "lobby" && !room.tournamentId && <IdleGuard onIdle={leaveIdle} onActive={markActive} onAway={markAway} />}

      {room.status === "ACTIVE" && (
        <div className="grid gap-6 lg:grid-cols-[1fr_17rem]">
          <div className="min-w-0 space-y-6">
            {phase === "countdown" && (
              <>
                {lastRound && <RoundReveal round={lastRound} players={room.players} meId={me.id} />}
                <div className="glass p-8 text-center">
                  <p className={`hud-label ${room.live!.suddenDeath ? "!text-warn" : ""}`}>
                    {room.live!.round === 1 ? tr("La partie commence") : room.live!.suddenDeath ? tr("Mort subite · manche décisive") : tr("Manche {0}/{1}", room.live!.round, room.rounds)}
                  </p>
                  <p className="font-display text-6xl font-bold text-neon" aria-live="polite">{live.secondsLeft}</p>
                  {room.live!.suddenDeath && (
                    <p className="mt-2 text-sm text-muted">
                      {tr("Égalité en tête :")} {room.players.filter((p) => p.finalist).map((p) => (p.id === me.id ? "toi" : p.displayName)).join(" contre ")}{tr(". Le meilleur score de cette manche l'emporte.")}
                    </p>
                  )}
                </div>
              </>
            )}
            {phase === "playing" && (live.clip ? (
              <LiveRound
                key={live.clip.playToken}
                clip={live.clip}
                secondsLeft={live.secondsLeft}
                progress={live.roundProgress}
                onSubmitted={() => live.markSubmitted(live.clip!.position)}
                onClosed={live.load}
                label={room.live?.suddenDeath ? tr("Mort subite · manche décisive") : undefined}
              />
            ) : (
              <Skeleton className="h-96" />
            ))}
            {(phase === "answered" || phase === "timeout") && room.live && (
              <div className="glass space-y-3 p-8 text-center">
                <p className="font-display text-xl font-semibold">{phase === "timeout" && !room.live.answered ? tr("Temps écoulé !") : tr("Réponse envoyée")}</p>
                <p className="text-sm text-muted">
                  {room.players.filter((p) => !p.left && p.answered).length}/{room.players.filter((p) => !p.left).length} {tr("joueurs ont répondu.")}
                  {phase === "answered" && tr(" Fin de la manche dans {0} s au plus tard.", live.secondsLeft)}
                </p>
                <TimerBar progress={live.roundProgress} />
              </div>
            )}
            {phase === "spectating" && room.live && (
              <div className="glass space-y-3 p-8 text-center">
                <p className="hud-label !text-warn">{tr("Mort subite")}</p>
                <p className="font-display text-xl font-semibold">
                  {room.players.filter((p) => p.finalist).map((p) => p.displayName).join(" contre ")} {tr("se départagent")}
                </p>
                <p className="text-sm text-muted">{tr("Seuls les joueurs à égalité en tête répondent à cette manche. Résultat dans")} {live.secondsLeft} {tr("s au plus tard.")}</p>
                <TimerBar progress={live.roundProgress} />
              </div>
            )}
            {phase === "voting" && room.live && (
              <VotePanel room={room} meId={me.id} act={act} secondsLeft={live.secondsLeft} progress={live.roundProgress} />
            )}
            {phase === "left" && (
              <Panel title={tr("Tu as quitté la partie")} text={tr("Tes points sont conservés. Le classement final s'affichera ici à la fin de la partie.")} />
            )}
          </div>
          <div className="space-y-6">
            <Scoreboard room={room} meId={me.id} />
            <GameChat scope="room" id={room.id} meId={me.id} team={room.players.find((p) => p.id === me.id)?.team ?? null} />
          </div>
        </div>
      )}

      {phase === "over" && <FinalResult room={room} meId={me.id} />}
    </section>
  );
}

function PlayerName({ p, meId }: { p: RoomPlayerDto; meId: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {p.team && <span aria-label={tr(TEAM_NAMES[p.team])} title={tr(TEAM_NAMES[p.team])} className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: TEAM_COLORS[p.team] }} />}
      <span className="truncate">{p.id === meId ? tr("Toi") : p.displayName}</span>
      <FlairBadge flair={p.flair} size={11} />
      {p.vip && <VipBadge />}
      {p.isHost && <span title={tr("Hôte du salon")} className="text-xs text-warn">★</span>}
      {p.finalist && <span title={tr("Dispute la mort subite")} className="rounded bg-warn/15 px-1 text-[10px] font-bold text-warn">{tr("MS")}</span>}
    </span>
  );
}

/** Duel par équipes : total de chaque équipe */
function TeamTotals({ room }: { room: RoomDto }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {room.teams.map((t) => (
        <div key={t.team} className="rounded-xl border p-3 text-center" style={{ borderColor: `${TEAM_COLORS[t.team]}88`, background: `${TEAM_COLORS[t.team]}14` }}>
          <p className="text-xs font-semibold" style={{ color: TEAM_COLORS[t.team] }}>{t.name}{t.placement === 1 && room.status === "FINISHED" ? " 🏆" : ""}</p>
          <p className="font-display text-2xl font-bold">{t.score}</p>
        </div>
      ))}
    </div>
  );
}

/** Salle d'attente d'un duel par équipes : une colonne par équipe, changement d'équipe, placement par l'hôte */
function TeamsLobby({ room, meId, act, kick }: { room: RoomDto; meId: string; act: (a: () => Promise<unknown>) => Promise<void> ; kick: (p: RoomPlayerDto) => Promise<void> }) {
  const mine = room.players.find((p) => p.id === meId)?.team;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {([1, 2] as const).map((t) => {
        const members = room.players.filter((p) => !p.left && p.team === t);
        const freeSeats = room.teamSize! - members.length;
        return (
          <div key={t} className="space-y-2 rounded-xl border p-3" style={{ borderColor: `${TEAM_COLORS[t]}66` }}>
            <div className="flex items-center justify-between">
              <p className="font-semibold" style={{ color: TEAM_COLORS[t] }}>{tr(TEAM_NAMES[t])}</p>
              <p className="text-xs text-muted">{members.length}/{room.teamSize}</p>
            </div>
            <ul className="space-y-2">
              {members.map((p) => (
                <li key={p.id} className="flex items-center gap-2 text-sm">
                  <Avatar name={p.displayName} url={p.avatarUrl} size={28} frame={p.flair.frame} />
                  <div className="min-w-0 flex-1"><PlayerName p={p} meId={meId} /></div>
                  {room.isHost && !room.system && p.id !== meId && (
                    <>
                      <button onClick={() => act(() => api.setRoomTeam(room.id, t === 1 ? 2 : 1, p.id))} className="text-xs text-muted hover:text-ink" aria-label={tr("Changer {0} d'équipe", p.displayName)}>⇄</button>
                      <button onClick={() => kick(p)} className="text-xs text-muted hover:text-danger" aria-label={tr("Retirer {0}", p.displayName)}>{tr("Retirer")}</button>
                    </>
                  )}
                </li>
              ))}
              {Array.from({ length: freeSeats }, (_, i) => (
                <li key={i} className="rounded-lg border border-dashed border-line/60 p-2 text-center text-xs text-muted">{tr("Place libre")}</li>
              ))}
            </ul>
            {mine !== t && freeSeats > 0 && (
              <button onClick={() => act(() => api.setRoomTeam(room.id, t))} className="btn-ghost w-full !py-1.5 text-sm">{tr("Rejoindre")} {tr(TEAM_NAMES[t])?.toLowerCase()}</button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Salle d'attente : code à partager, joueurs, invitations d'amis, réglages et règles ; l'hôte lance la partie. */
function Lobby({ room, meId, act }: { room: RoomDto; meId: string; act: (a: () => Promise<unknown>) => Promise<void> }) {
  const confirm = useConfirm();
  const router = useRouter();
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const kick = async (p: RoomPlayerDto) => {
    const ok = await confirm({
      title: tr("Retirer {0} ?", p.displayName),
      message: tr("Ce joueur ne pourra plus revenir dans ce salon."),
      confirmLabel: tr("Retirer"),
      danger: true,
    });
    if (ok !== false) await act(() => api.kickFromRoom(room.id, p.id));
  };
  const close = async () => {
    const ok = await confirm({ title: tr("Fermer le salon ?"), message: tr("Tous les joueurs sortiront de la salle d'attente."), confirmLabel: tr("Fermer"), danger: true });
    if (ok === false) return;
    await act(async () => {
      await api.closeRoom(room.id);
      router.push("/rooms");
    });
  };
  const [friends, setFriends] = useState<UserSummaryDto[]>([]);
  const [invited, setInvited] = useState<Set<string>>(new Set());
  useEffect(() => {
    api.friends().then(setFriends, () => setFriends([]));
  }, []);

  const copy = async (what: "code" | "link") => {
    const text = what === "code" ? formatRoomCode(room.code) : `${window.location.origin}${BASE_PATH}/rooms/join/${formatRoomCode(room.code)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      window.prompt("Copie ce texte :", text);
    }
  };

  const active = room.players.filter((p) => !p.left);
  const free = room.maxPlayers - active.length;
  const invitable = friends.filter((f) => !room.players.some((p) => p.id === f.id));
  const host = room.players.find((p) => p.isHost);

  return (
    <div className="space-y-6">
      <div className="glass space-y-4 p-6 text-center">
        <p className="hud-label">
          {tr("Salon")} {tr(ROOM_VISIBILITY_LABEL[room.visibility]).toLowerCase()} {tr("· code")}
        </p>
        <p className="font-mono text-4xl font-bold tracking-[0.2em] text-neon sm:text-5xl" aria-label={tr("Code {0}", room.code.split("").join(" "))}>{formatRoomCode(room.code)}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button onClick={() => copy("code")} className="btn-ghost">{copied === "code" ? tr("Code copié ✓") : tr("Copier le code")}</button>
          <button onClick={() => copy("link")} className="btn-ghost">{copied === "link" ? tr("Lien copié ✓") : tr("Copier le lien d'invitation")}</button>
        </div>
        <p className="text-sm text-muted">
          {room.game.name} · {tr(ROOM_MODE_LABEL[room.mode])} · {room.rounds} {tr("manches ·")} {room.roundSec} {tr("s par manche")}{room.suddenDeath ? tr(" · mort subite") : ""} {tr("· rejoindre est gratuit")}
        </p>
        <p className="text-xs text-muted">
          {room.visibility === "PUBLIC"
            ? tr("Visible dans la liste des salons publics : n'importe quel joueur peut rejoindre tant qu'il reste de la place.")
            : tr("Invisible dans les listes : seuls tes amis invités et ceux qui ont le code peuvent entrer.")}{" "}
          {tr("Partie non classée.")}
        </p>
        {room.system && (
          <p className="text-xs text-success">
            {tr("Salon gratuit par défaut : ouvert à tous, sans VIP. Le premier joueur arrivé est l'hôte ; s'il part, le suivant prend le relais. Personne ne peut y être retiré, et chacun choisit son équipe.")}
          </p>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="glass space-y-4 p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">{tr("Joueurs")}</h2>
            <p className="text-sm text-muted">{active.length}/{room.maxPlayers} · {free > 0 ? tr("{0} place{1} libre{2}", free, free > 1 ? "s" : "", free > 1 ? "s" : "") : "complet"}</p>
          </div>
          {room.teamSize ? (
            <TeamsLobby room={room} meId={meId} act={act} kick={kick} />
          ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {active.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-xl border border-line/60 bg-surface/60 p-3">
                <Avatar name={p.displayName} url={p.avatarUrl} size={36} frame={p.flair.frame} />
                <div className="min-w-0 flex-1 text-sm"><PlayerName p={p} meId={meId} /></div>
                {room.isHost && !room.system && p.id !== meId && (
                  <button onClick={() => kick(p)} className="text-xs text-muted hover:text-danger" aria-label={tr("Retirer {0}", p.displayName)}>
                    {tr("Retirer")}
                  </button>
                )}
              </li>
            ))}
            {Array.from({ length: free }, (_, i) => (
              <li key={`free-${i}`} className="rounded-xl border border-dashed border-line/60 p-3 text-center text-sm text-muted">{tr("Place libre")}</li>
            ))}
          </ul>
          )}
          {room.isHost ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <button disabled={!room.canStart} onClick={() => act(() => api.startRoom(room.id))} className="btn-primary w-full sm:w-auto">{tr("Lancer la partie")}</button>
                <button onClick={close} className="btn-ghost">{tr("Fermer le salon")}</button>
              </div>
              {!room.canStart && (
                <p className="text-sm text-muted">
                  {room.teamSize ? tr("Il faut {0} joueurs dans chaque équipe pour lancer la partie.", room.teamSize) : tr("Il faut au moins {0} joueurs pour lancer la partie.", room.impostor ? IMPOSTOR_MIN_PLAYERS : ROOM_MIN_PLAYERS)}
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted">{tr("En attente du lancement par")} {host?.displayName ?? tr("l'hôte")}…</p>
          )}
        </div>

        <div className="space-y-6">
          <GameChat scope="room" id={room.id} meId={meId} team={room.players.find((p) => p.id === meId)?.team ?? null} />
          <div className="glass space-y-3 p-6">
            <h2 className="font-display text-lg font-semibold">{tr("Inviter des amis")}</h2>
            {invitable.length ? (
              <ul className="space-y-2">
                {invitable.map((f) => (
                  <li key={f.id} className="flex items-center gap-2 text-sm">
                    <Avatar name={f.displayName} url={f.avatarUrl} size={24} />
                    <span className="min-w-0 flex-1 truncate">{f.displayName}</span>
                    <button
                      disabled={invited.has(f.id) || free === 0}
                      onClick={() => act(async () => {
                        await api.inviteToRoom(room.id, f.id);
                        setInvited((s) => new Set(s).add(f.id));
                      })}
                      className="btn-ghost !px-3 !py-1 text-xs"
                    >
                      {invited.has(f.id) ? tr("Invité ✓") : tr("Inviter")}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{tr("Partage le code ou le lien : tout joueur avec un compte peut rejoindre.")}</p>
            )}
          </div>
          <div className="glass space-y-2 p-6">
            <h2 className="font-display text-lg font-semibold">{tr("Règles")}</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
              {[...ROOM_RULES, ...(room.impostor ? IMPOSTOR_RULES : []), ...(room.teamSize ? TEAM_RULES : []), ...(room.suddenDeath ? SUDDEN_DEATH_RULES : [])].map((r) => <li key={r}>{tr(r)}</li>)}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Classement en direct : score de chaque joueur et qui a déjà répondu (jamais la réponse elle-même). */
function Scoreboard({ room, meId }: { room: RoomDto; meId: string }) {
  return (
    <aside className="glass h-fit space-y-3 p-5">
      <p className="hud-label">{room.game.name} · {room.live?.suddenDeath ? tr("mort subite") : tr("manche {0}/{1}", room.live?.round ?? room.rounds, room.rounds)}</p>
      {room.teamSize && <TeamTotals room={room} />}
      <ol className="space-y-2">
        {room.players.map((p, i) => (
          <li key={p.id} className={`flex items-center gap-2 text-sm ${p.left ? "opacity-50" : ""}`}>
            <span className="w-4 text-right text-muted">{i + 1}</span>
            <Avatar name={p.displayName} url={p.avatarUrl} size={24} frame={p.flair.frame} />
            <div className="min-w-0 flex-1"><PlayerName p={p} meId={meId} /></div>
            {p.left ? <span className="text-xs text-muted">{tr("parti")}</span> : p.answered && <span className="text-xs text-success" title={tr("A répondu")}>✓</span>}
            <span className="w-12 text-right font-display font-bold">{p.score}</span>
          </li>
        ))}
      </ol>
    </aside>
  );
}

/**
 * Mode Intrus : vote d'après les rangs proposés par chacun (sans rang réel ni points).
 * L'intrus ne sait pas qu'il l'est : tout le monde vote de la même façon, jamais pour soi.
 */
function VotePanel({
  room, meId, act, secondsLeft, progress,
}: { room: RoomDto; meId: string; act: (a: () => Promise<unknown>) => Promise<void>; secondsLeft: number; progress: number }) {
  const live = room.live!;
  const inGame = room.players.filter((p) => !p.left);
  const guessOf = (id: string) => live.guesses.find((g) => g.userId === id);
  return (
    <div className="glass space-y-4 p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="hud-label text-neon">{tr("Manche")} {live.round} {tr("· vote")}</p>
          <h2 className="font-display text-xl font-semibold">{tr("Qui a vu un autre clip ?")}</h2>
        </div>
        <p className={`font-display text-2xl font-bold ${secondsLeft <= 5 ? "text-danger" : ""}`} aria-live="polite">{secondsLeft} {tr("s")}</p>
      </div>
      <TimerBar progress={progress} />
      <p className="text-sm text-muted">
        {tr("Compare les rangs proposés : l'intrus a regardé un clip d'un autre rang.")} {live.voted.length}/{inGame.length} {tr("votes.")}
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {inGame.map((p) => {
          const g = guessOf(p.id);
          const mine = live.myVote === p.id;
          return (
            <li key={p.id}>
              <button
                disabled={p.id === meId || !!live.myVote}
                onClick={() => act(() => api.voteInRoom(room.id, p.id))}
                aria-pressed={mine}
                className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left text-sm transition ${mine ? "border-neon bg-neon/10" : "border-line/60 bg-surface/60 enabled:hover:border-violet"} disabled:cursor-default`}
              >
                <Avatar name={p.displayName} url={p.avatarUrl} size={32} frame={p.flair.frame} />
                <div className="min-w-0 flex-1"><PlayerName p={p} meId={meId} /></div>
                {g ? (
                  <span className="flex items-center gap-1.5" style={{ color: g.rank.color }}><RankEmblem rank={g.rank} size={22} />{g.rank.name}</span>
                ) : (
                  <span className="text-muted">{tr("pas de réponse")}</span>
                )}
                {live.voted.includes(p.id) && <span className="text-xs text-success" title={tr("A voté")}>✓</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-sm">
        {live.myVote
          ? <>{tr("Ton vote :")} <strong>{room.players.find((p) => p.id === live.myVote)?.displayName}</strong>{tr(". Résultat quand tout le monde aura voté.")}</>
          : <span className="text-muted">{tr("Choisis un joueur (pas toi). Un seul vote par manche.")}</span>}
      </p>
    </div>
  );
}

/** Mode Intrus : qui était l'intrus, son clip, les votes et les points du vote. */
function ImpostorReveal({ round, players, meId }: { round: RoomRoundDto; players: RoomPlayerDto[]; meId: string }) {
  const imp = round.impostor!;
  const who = players.find((p) => p.id === imp.userId);
  const name = imp.userId === meId ? tr("Toi") : who?.displayName ?? tr("Un joueur parti");
  const against = imp.votes.filter((v) => v.targetId === imp.userId).length;
  return (
    <div className={`rounded-xl border p-4 text-sm ${imp.caught ? "border-success/50 bg-success/10" : "border-warn/50 bg-warn/10"}`}>
      <p className="font-semibold">
        {imp.userId === meId ? tr("Tu étais") : tr("{0} était", name)} {tr("l'intrus")}{" "}
        <span className="font-normal text-muted">
          {tr("(clip")} <span style={{ color: imp.rank.color }}>{imp.rank.name}</span>, {against} {tr("vote")}{against > 1 ? "s" : ""} {tr("contre")} {imp.userId === meId ? "toi" : "lui"})
        </span>
      </p>
      <p className="mt-1">
        {imp.caught
          ? tr("Démasqué : +{0} pour {1}.", imp.bonuses[0]?.points ?? 0, imp.bonuses.map((b) => (b.userId === meId ? "toi" : players.find((p) => p.id === b.userId)?.displayName ?? "?")).join(", "))
          : tr("Pas démasqué : +{0} pour {1}.", imp.bonuses[0]?.points ?? 0, imp.userId === meId ? tr("toi") : name)}
      </p>
    </div>
  );
}

/** Fin de manche : rang réel et réponse de chaque joueur. */
function RoundReveal({ round, players: all, meId }: { round: RoomRoundDto; players: RoomPlayerDto[]; meId: string }) {
  // Manche décisive : seuls les finalistes y ont répondu
  const players = round.suddenDeath ? all.filter((p) => round.answers.some((a) => a.userId === p.id) || p.finalist) : all;
  return (
    <div className="glass space-y-4 p-6">
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="hud-label">{round.suddenDeath ? tr("Mort subite") : tr("Manche {0}", round.position)} {tr("· rang réel")}</p>
        <RankEmblem rank={round.correctRank} size={64} />
        <p className="font-display text-lg font-bold" style={{ color: round.correctRank.color }}>{round.correctRank.name}</p>
      </div>
      {round.impostor && <ImpostorReveal round={round} players={all} meId={meId} />}
      <ul className="grid gap-2 sm:grid-cols-2">
        {players.map((p) => {
          const a = round.answers.find((x) => x.userId === p.id);
          return (
            <li key={p.id} className="flex items-center gap-2 rounded-lg bg-surface/60 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1"><PlayerName p={p} meId={meId} /></div>
              <span className="text-muted">{a ? a.rank.name : "—"}</span>
              <span className={`w-12 text-right font-bold ${a && a.score > 0 ? "text-success" : "text-muted"}`}>+{a?.score ?? 0}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Fin de partie : classement final (places partagées en cas d'égalité) et détail manche par manche. */
function FinalResult({ room, meId }: { room: RoomDto; meId: string }) {
  if (room.status === "CLOSED") {
    return (
      <Panel title={tr("Salon fermé")} text={tr("Ce salon a été fermé avant le lancement de la partie.")}>
        <Link href="/rooms" className="btn-primary mx-auto w-fit">{tr("Salons")}</Link>
      </Panel>
    );
  }
  const me = room.players.find((p) => p.id === meId);
  const winners = room.players.filter((p) => p.placement === 1);
  return (
    <div className="space-y-6">
      <div className="glass space-y-2 p-8 text-center">
        <p className="hud-label">{tr("Partie terminée ·")} {room.game.name}</p>
        {room.teamSize ? (
          <>
            <p className="font-display text-3xl font-bold">
              {room.teams.every((t) => t.placement === 1) ? tr("Match nul") : me?.placement === 1 ? tr("Victoire de ton équipe !") : tr("Défaite de ton équipe")}
            </p>
            <TeamTotals room={room} />
          </>
        ) : (
          <>
            <p className="font-display text-3xl font-bold">
              {me?.placement === 1 ? (winners.length > 1 ? tr("Victoire partagée !") : tr("Victoire !")) : me?.placement ? tr("{0}e place", me.placement) : tr("Partie terminée")}
            </p>
            <p className="text-sm text-muted">
              {winners.length > 1 ? tr("Égalité en tête : {0}", winners.map((w) => w.displayName).join(", ")) : tr("Vainqueur : {0}", winners[0]?.displayName ?? "—")}
            </p>
          </>
        )}
        {room.decidedBy && room.decidedBy !== "POINTS" && <p className="text-sm text-warn">{tr(DECIDED_BY_LABEL[room.decidedBy])}</p>}
      </div>

      <ol className="glass divide-y divide-line/60 p-2">
        {room.players.map((p) => (
          <li key={p.id} className="flex items-center gap-3 px-3 py-3">
            <span className={`w-8 text-center font-display text-lg font-bold ${p.placement === 1 ? "text-neon" : "text-muted"}`}>{p.placement ?? "—"}</span>
            <PlayerLink id={p.id} className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar name={p.displayName} url={p.avatarUrl} size={32} frame={p.flair.frame} />
              <div className="min-w-0 text-sm"><PlayerName p={p} meId={meId} /></div>
            </PlayerLink>
            {p.left && <span className="text-xs text-muted">{tr("parti en cours de partie")}</span>}
            <span className="font-display text-xl font-bold">{p.score}</span>
          </li>
        ))}
      </ol>

      {room.details.length > 0 && (
        <div className="glass overflow-x-auto p-6">
          <h2 className="mb-3 font-display text-lg font-semibold">{tr("Manche par manche")}</h2>
          <table className="w-full min-w-[32rem] text-sm">
            <thead className="text-left text-muted">
              <tr>
                <th className="py-1 font-normal">{tr("Joueur")}</th>
                {room.details.map((d) => (
                  <th key={d.position} className="font-normal">
                    <span className="flex items-center gap-1" style={{ color: d.correctRank.color }}>
                      {d.suddenDeath ? "MS" : `#${d.position}`} <RankEmblem rank={d.correctRank} size={18} /> {d.correctRank.name}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {room.players.map((p) => (
                <tr key={p.id} className="border-t border-line/60">
                  <td className="py-2 pr-3">{p.id === meId ? tr("Toi") : p.displayName}</td>
                  {room.details.map((d) => {
                    const a = d.answers.find((x) => x.userId === p.id);
                    const bonus = d.impostor?.bonuses.find((b) => b.userId === p.id)?.points ?? 0;
                    return (
                      <td key={d.position} className="pr-3">
                        {a ? `${a.rank.name} · ${a.score}` : "—"}
                        {bonus > 0 && <span className="text-success"> +{bonus}</span>}
                        {d.impostor?.userId === p.id && <span className="ml-1 rounded bg-warn/20 px-1 text-[10px] font-bold uppercase text-warn">{tr("intrus")}</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {room.tournamentId ? (
        <div className="text-center"><Link href={`/tournaments/${room.tournamentId}`} className="btn-primary">{tr("Retour au tournoi")}</Link></div>
      ) : (
        <Finished />
      )}
    </div>
  );
}

/** Partie terminée : le salon est retiré (plus rejoignable) ; les résultats restent ici et dans l'historique. */
function Finished() {
  return (
    <div className="glass space-y-3 p-6 text-center">
      <p className="text-sm text-muted">
        {tr("Partie terminée : ce salon est fermé et n'est plus rejoignable. Tes résultats restent dans ton historique.")}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href="/rooms" className="btn-primary">{tr("Rejouer dans un salon")}</Link>
        <Link href="/rooms/history" className="btn-ghost">{tr("Historique")}</Link>
      </div>
    </div>
  );
}
