"use client";

import { usePathname } from "next/navigation";
import { LOCALE, otherLocaleHref } from "@/lib/i18n";

/**
 * Lien vers la même page dans l'autre langue. Lien classique (pas next/link) : le site anglais (/en) est une autre
 * construction du site, le changement de langue recharge donc la page.
 */
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const pathname = usePathname() ?? "/";
  const href = otherLocaleHref(pathname);
  return (
    <a href={href} hrefLang={LOCALE === "en" ? "fr" : "en"} lang={LOCALE === "en" ? "fr" : "en"} className={className || "text-muted hover:text-ink"}>
      {LOCALE === "en" ? "🇫🇷 Version française" : "🇬🇧 English version"}
    </a>
  );
}
