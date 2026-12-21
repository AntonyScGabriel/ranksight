"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GAME_NAMES, GAME_SLUGS, ROOM_MODES, ROOM_MODE_LABEL, type GameSlug, type RoomMode } from "@ranksight/shared";
import { api } from "@/lib/api";
import { errorMessage } from "@/components/AuthForm";
import { t } from "@/lib/i18n";

/** Attente : nouvelle recherche toutes les 5 secondes, pendant 2 minutes au plus */
const WAIT_EVERY_MS = 5_000;
const WAIT_MAX_MS = 120_000;

/**
 * « Jouer maintenant » (section Salons) : rejoint aussitôt un salon public compatible (même jeu, même mode), salons
 * gratuits par défaut compris. Sans place libre : patienter, ou, pour un VIP, créer un salon public.
 * Partie personnalisée : aucun point de classement.
 */
export function QuickPlay({ vip }: { vip: boolean }) {
  const router = useRouter();
  const [game, setGame] = useState<GameSlug>(GAME_SLUGS[0]);
  const [mode, setMode] = useState<RoomMode>("CLASSIC");
  const [state, setState] = useState<"idle" | "searching" | "none" | "waiting">("idle");
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waitingSince = useRef(0);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const attempt = async (create: boolean) => {
    setError(null);
    try {
      const r = await api.quickPlay(game, mode, create);
      if (r.room) {
        router.push(`/rooms/${r.room.id}`);
        return true;
      }
      return false;
    } catch (e) {
      setError(errorMessage(e, t("Impossible de trouver une partie pour le moment.")));
      setState("idle");
      return true;
    }
  };

  const search = async () => {
    if (state === "searching") return;
    setState("searching");
    if (!(await attempt(false))) setState("none");
  };

  const wait = () => {
    setState("waiting");
    waitingSince.current = Date.now();
    const poll = async () => {
      if (await attempt(false)) return;
      if (Date.now() - waitingSince.current >= WAIT_MAX_MS) {
        setState("none");
        setError(vip
          ? t("Toujours aucune place sur ce jeu et ce mode. Crée un salon public : les prochains joueurs te rejoindront.")
          : t("Toujours aucune place sur ce jeu et ce mode. Essaie un autre jeu ou un autre mode, ou réessaie dans un instant."));
        return;
      }
      timer.current = setTimeout(poll, WAIT_EVERY_MS);
    };
    timer.current = setTimeout(poll, WAIT_EVERY_MS);
  };

  const stopWaiting = () => {
    if (timer.current) clearTimeout(timer.current);
    setState("idle");
  };

  const create = async () => {
    stopWaiting();
    setState("searching");
    await attempt(true);
  };

  return (
    <div className="glass space-y-4 p-6">
      <div>
        <h2 className="font-display text-xl font-semibold">{t("Jouer maintenant")}</h2>
        <p className="text-sm text-muted">
          {t("Rejoins tout de suite une partie publique, gratuitement. Partie personnalisée : de l'XP, mais aucun point de classement (seuls les duels au hasard comptent pour le classement).")}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="hud-label">{t("Jeu")}</span>
          <select value={game} disabled={state === "searching" || state === "waiting"} onChange={(e) => { setGame(e.target.value as GameSlug); setState("idle"); }} className="input">
            {GAME_SLUGS.map((s) => <option key={s} value={s}>{GAME_NAMES[s]}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="hud-label">{t("Mode")}</span>
          <select value={mode} disabled={state === "searching" || state === "waiting"} onChange={(e) => { setMode(e.target.value as RoomMode); setState("idle"); }} className="input">
            {ROOM_MODES.map((m) => <option key={m} value={m}>{t(ROOM_MODE_LABEL[m])}</option>)}
          </select>
        </label>
      </div>
      {state === "none" ? (
        <div className="space-y-3 rounded-xl border border-line/60 p-4 text-sm">
          <p>{t("Aucune place libre sur")} {GAME_NAMES[game]} {t("en mode «")} {t(ROOM_MODE_LABEL[mode])} {t("» pour l'instant (salons gratuits complets ou en cours).")}</p>
          <div className="flex flex-wrap gap-2">
            {vip ? (
              <button onClick={create} className="btn-primary !py-2">{t("Créer un salon public")}</button>
            ) : (
              <Link href="/shop" className="btn-ghost">{t("Créer un salon : VIP")}</Link>
            )}
            <button onClick={wait} className={vip ? "btn-ghost" : "btn-primary !py-2"}>{t("Patienter")}</button>
          </div>
        </div>
      ) : state === "waiting" ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neon/40 p-4 text-sm" aria-live="polite">
          <p>{t("Recherche d'un salon… tu rejoindras le premier qui s'ouvre.")}</p>
          <div className="flex gap-2">
            {vip && <button onClick={create} className="btn-ghost">{t("Créer plutôt")}</button>}
            <button onClick={stopWaiting} className="btn-ghost">{t("Arrêter")}</button>
          </div>
        </div>
      ) : (
        <button onClick={search} disabled={state === "searching"} className="btn-primary w-full sm:w-auto">
          {state === "searching" ? t("Recherche…") : t("Jouer maintenant")}
        </button>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
