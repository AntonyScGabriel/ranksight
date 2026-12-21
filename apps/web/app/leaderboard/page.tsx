"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { io } from "socket.io-client";
import { GAME_NAMES, GAME_SLUGS, type LeaderboardEntryDto, type LeaderboardGame, type SeasonDto } from "@ranksight/shared";
import { api, WS_URL } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Avatar } from "@/components/Header";
import { VipBadge } from "@/components/VipBadge";
import { PlayerLink } from "@/components/PlayerLink";
import { FlairBadge, TitleText } from "@/components/Flair";
import { LoginRequired, Skeleton } from "@/components/States";
import { t, DATE_LOCALE } from "@/lib/i18n";

const SCOPES = [["global", "Global"], ["friends", "Amis"]] as const;
const PERIODS = [["daily", "Jour"], ["weekly", "Semaine"], ["season", "Saison"], ["all_time", "Total"], ["infinite", "Infini"], ["contributors", "Contributeurs"]] as const;
const GAMES = [["all", "Tous les jeux"], ...GAME_SLUGS.map((s) => [s, GAME_NAMES[s]] as const)] as const;

type Board = { entries: LeaderboardEntryDto[]; me: { rank: number; score: number } | null };

export default function LeaderboardPage() {
  return (
    <Suspense>
      <Leaderboard />
    </Suspense>
  );
}

function Leaderboard() {
  const { me, loading } = useSession();
  const initialPeriod = useSearchParams().get("period");
  const [scope, setScope] = useState<string>("global");
  const [period, setPeriod] = useState<string>(PERIODS.some(([k]) => k === initialPeriod) ? initialPeriod! : "daily");
  const [game, setGame] = useState<LeaderboardGame>("all");
  // Le mode Infini n'a qu'un classement, tous jeux confondus
  const effectiveGame: LeaderboardGame = period === "infinite" ? "all" : game;
  const [data, setData] = useState<Board | null>(null);
  const [allSeasons, setSeasons] = useState<SeasonDto[]>([]);
  // Saisons commencées (de la plus récente à la plus ancienne) et prochaine saison annoncée
  const seasons = useMemo(() => allSeasons.filter((s) => !s.upcoming), [allSeasons]);
  const nextSeason = useMemo(() => allSeasons.filter((s) => s.upcoming).at(-1) ?? null, [allSeasons]);
  const [seasonKey, setSeasonKey] = useState<string>("");
  const season = seasons.find((s) => s.key === seasonKey) ?? seasons[0];
  const pastSeason = period === "season" && season && !season.current ? season.key : undefined;
  /** Classement des contributeurs : clips acceptés, par saison ou depuis le lancement ("all") */
  const contributors = period === "contributors";
  const [contribPeriod, setContribPeriod] = useState<string>("");
  const contribSeason = contribPeriod === "all" ? null : (seasons.find((s) => s.key === contribPeriod) ?? seasons[0] ?? null);
  const contribKey = contribPeriod === "all" ? "all" : contribSeason?.key;
  const [reward, setReward] = useState<string | null>(null);

  useEffect(() => {
    if (me) api.seasons().then(setSeasons).catch(() => setSeasons([]));
  }, [me]);

  const load = useCallback(() => {
    if (contributors) {
      api
        .contributors(scope, contribKey)
        .then((b) => {
          setData(b);
          setReward(b.reward);
        })
        .catch(() => setData({ entries: [], me: null }));
      return;
    }
    api.leaderboard(period, scope, effectiveGame, pastSeason).then(setData).catch(() => setData({ entries: [], me: null }));
  }, [contributors, contribKey, period, scope, effectiveGame, pastSeason]);

  useEffect(() => {
    if (!me) return;
    load();
    // Contributeurs : mis à jour à chaque acceptation de clip, rechargé à l'ouverture de l'onglet
    if (contributors) return;
    // Saison terminée : classement définitif, pas de temps réel
    if (pastSeason) return;
    // Temps réel : le serveur signale un changement, on recharge la page affichée
    const socket = io(`${WS_URL}/ws/leaderboards`, { transports: ["websocket"] });
    api.leaderboardKeys(effectiveGame).then((keys) => keys[period] && socket.emit("subscribe", keys[period])).catch(() => undefined);
    socket.on("lb:changed", load);
    return () => {
      socket.disconnect();
    };
  }, [me, contributors, period, effectiveGame, pastSeason, load]);

  if (loading) return <Skeleton />;
  if (!me) return <LoginRequired next="/leaderboard" text={t("Connecte-toi pour voir les classements.")} />;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold">{t("Classements")}</h1>
        <Link href="/ranked" className="btn-ghost">{t("Classement compétitif (duels) →")}</Link>
      </div>
      <div className="flex flex-wrap gap-2">
        <Tabs items={SCOPES} value={scope} onChange={setScope} />
        <Tabs items={PERIODS} value={period} onChange={setPeriod} />
        {period === "season" && seasons.length > 0 && (
          <select value={season?.key ?? ""} onChange={(e) => setSeasonKey(e.target.value)} aria-label={t("Saison")} className="input !w-auto">
            {seasons.map((s) => <option key={s.key} value={s.key}>{s.label}{s.current ? t(" (en cours)") : ""}</option>)}
          </select>
        )}
        {contributors && seasons.length > 0 && (
          <select value={contribKey ?? ""} onChange={(e) => setContribPeriod(e.target.value)} aria-label={t("Période")} className="input !w-auto">
            {seasons.map((s) => <option key={s.key} value={s.key}>{s.label}{s.current ? t(" (en cours)") : ""}</option>)}
            <option value="all">{t("Depuis le lancement")}</option>
          </select>
        )}
        {period !== "infinite" && !contributors && (
          <select value={game} onChange={(e) => setGame(e.target.value as LeaderboardGame)} aria-label={t("Jeu")} className="input !w-auto">
            {GAMES.map(([k, label]) => <option key={k} value={k}>{t(label)}</option>)}
          </select>
        )}
      </div>

      {period === "season" && season && <SeasonBanner season={season} />}
      {period === "season" && nextSeason && !seasons.some((s) => s.current) && <NextSeasonBanner season={nextSeason} />}
      {contributors && <ContributorsBanner season={contribSeason} reward={reward} />}

      {data?.me && (
        <div className="glass flex items-center justify-between border-violet/50 p-4">
          <span className="hud-label">{t("Ta position")}</span>
          <span className="font-mono text-lg">#{data.me.rank} · {contributors ? clipsLabel(data.me.score) : `${data.me.score} pts`}</span>
        </div>
      )}

      <ol className="glass divide-y divide-line/60 overflow-hidden">
        {data?.entries.map((e) => (
          <li key={e.userId} className={`flex items-center gap-4 px-4 py-3 ${e.userId === me.id ? "bg-violet/10" : ""}`}>
            <span className={`w-8 font-mono ${e.rank <= 3 ? "text-neon" : "text-muted"}`}>{e.rank}</span>
            <PlayerLink id={e.userId}><Avatar name={e.username} url={e.avatarUrl} size={36} frame={e.flair.frame} /></PlayerLink>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 font-medium">
                <PlayerLink id={e.userId}>{e.username}</PlayerLink>
                <FlairBadge flair={e.flair} size={12} />
                {e.vip && <VipBadge />}
              </span>
              {e.flair.title && <TitleText title={e.flair.title} className="block" />}
            </span>
            <span className="font-mono">{contributors ? clipsLabel(e.score) : e.score}</span>
          </li>
        ))}
        {data && data.entries.length === 0 && (
          <li className="p-8 text-center text-muted">
            {scope === "friends" ? (
              <>{t("Ajoute des amis pour comparer vos scores.")} <Link href="/friends" className="text-neon underline">{t("Trouver des joueurs")}</Link></>
            ) : contributors ? (
              <>{t("Aucun clip proposé par un joueur n'a encore été accepté sur cette période.")} <Link href="/submit" className="text-neon underline">{t("Proposer un clip")}</Link></>
            ) : (
              t("Personne n'a encore marqué de points sur cette période.")
            )}
          </li>
        )}
      </ol>
    </section>
  );
}

function Tabs({ items, value, onChange }: { items: readonly (readonly [string, string])[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-line bg-surface p-1">
      {items.map(([k, label]) => (
        <button key={k} onClick={() => onChange(k)} className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm transition ${value === k ? "bg-violet text-white" : "text-muted hover:text-ink"}`}>
          {t(label)}
        </button>
      ))}
    </div>
  );
}

const clipsLabel = (n: number) => `${n} clip${n > 1 ? "s" : ""}`;

function ContributorsBanner({ season, reward }: { season: SeasonDto | null; reward: string | null }) {
  return (
    <div className="glass space-y-1 border-violet/40 p-4">
      <p className="font-display text-lg font-semibold">{season ? t("Contributeurs · {0}", season.label) : t("Contributeurs depuis le lancement")}</p>
      <p className="text-sm text-muted">
        {t("Nombre de clips proposés et acceptés par l'équipe")}{season ? t(" pendant la saison") : ""}{t(". À égalité, le premier à atteindre ce nombre passe devant.")}
        {season && reward && (season.current ? t(" À la fin de la saison, le premier reçoit le titre « {0} ».", reward) : t(" Le premier a reçu le titre « {0} ».", reward))}
      </p>
    </div>
  );
}

const longDate = (iso: string) => new Date(iso).toLocaleDateString(DATE_LOCALE, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Récompenses annoncées, ou saison sans récompense */
function rewardsText(season: SeasonDto) {
  if (!season.rewards) return t("Saison sans récompense.");
  const r = season.rewards;
  return t("Le 1er remporte le titre « {0} », le top 3 le titre « {1} » et le top 10 le badge « {2} ».", r.champion.name, r.podium.name, r.top10.name);
}

function NextSeasonBanner({ season }: { season: SeasonDto }) {
  return (
    <div className="glass space-y-1 border-neon/30 p-4">
      <p className="font-display text-lg font-semibold">{t("Prochaine saison :")} {season.label}</p>
      <p className="text-sm text-muted">{t("Du")} {longDate(season.startsAt)} {t("au")} {longDate(season.endsAt)}. {rewardsText(season)}</p>
    </div>
  );
}

function SeasonBanner({ season }: { season: SeasonDto }) {
  // Heure figée à l'affichage de la page (suffisant pour un décompte en jours)
  const [now] = useState(() => Date.now());
  const daysLeft = Math.max(0, Math.ceil((new Date(season.endsAt).getTime() - now) / 86_400_000));
  return (
    <div className="glass flex flex-wrap items-center justify-between gap-3 border-violet/40 p-4">
      <div>
        <p className="font-display text-lg font-semibold">{season.label}</p>
        <p className="text-sm text-muted">
          {season.current
            ? t("Se termine le {0} (dans {1} jour{2}). {3}", longDate(season.endsAt), daysLeft, daysLeft > 1 ? "s" : "", rewardsText(season))
            : season.closed
              ? t("Saison terminée : classement définitif.")
              : t("Saison terminée : classement en cours de clôture.")}
        </p>
      </div>
      {season.current && <span className="rounded-full bg-violet/20 px-3 py-1 text-xs font-semibold text-violet-soft">{t("En cours")}</span>}
    </div>
  );
}
