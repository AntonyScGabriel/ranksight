"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { LOCALE, otherLocaleHref } from "@/lib/i18n";

const KEY = "rg:lang-suggest";

/**
 * Propose l'autre langue quand celle du navigateur ne correspond pas au site affiché : la version anglaise aux visiteurs
 * non francophones du site français, la version française aux francophones du site anglais. Jamais de redirection
 * automatique (les moteurs de recherche doivent voir chaque version) ; le bandeau fermé ne revient plus.
 */
export function LanguageSuggest() {
  const pathname = usePathname() ?? "/";
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(KEY)) return;
    } catch {
      return;
    }
    const langs = (navigator.languages?.length ? navigator.languages : [navigator.language]).map((l) => l.toLowerCase());
    const prefersFrench = langs.some((l) => l.startsWith("fr"));
    const timer = setTimeout(() => setShow(LOCALE === "fr" ? !prefersFrench : prefersFrench && langs[0]!.startsWith("fr")), 0);
    return () => clearTimeout(timer);
  }, []);

  if (!show) return null;
  const close = () => {
    setShow(false);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      // Stockage indisponible : le bandeau reviendra à la prochaine visite
    }
  };
  const href = `${otherLocaleHref(pathname)}${typeof window !== "undefined" ? window.location.search : ""}`;

  return (
    <div className="border-b border-line bg-surface-2/80 text-sm" lang={LOCALE === "en" ? "fr" : "en"}>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2">
        <p>{LOCALE === "en" ? "RankGuess existe aussi en français." : "RankGuess is also available in English."}</p>
        <div className="flex items-center gap-3">
          <a href={href} onClick={close} className="font-semibold text-neon hover:underline">
            {LOCALE === "en" ? "Passer en français" : "Switch to English"}
          </a>
          <button type="button" onClick={close} aria-label={LOCALE === "en" ? "Fermer" : "Close"} className="text-muted hover:text-ink">×</button>
        </div>
      </div>
    </div>
  );
}
