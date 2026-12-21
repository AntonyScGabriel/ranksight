import Link from "next/link";
import { GAME_NAMES, GAME_SLUGS } from "@ranksight/shared";
import { t } from "@/lib/i18n";
import { LanguageSwitch } from "@/components/LanguageSwitch";

const LINKS: [string, string][] = [
  ["/how-to-play", t("Comment jouer")],
  ["/faq", "FAQ"],
  ["/suggestions", t("Suggestions")],
  ["/contact", t("Contact")],
  ["/legal/mentions", t("Mentions légales")],
  ["/legal/cgu", t("CGU")],
  ["/legal/cgv", t("CGV")],
  ["/legal/confidentialite", t("Confidentialité")],
  ["/legal/cookies", t("Cookies")],
];

export function Footer() {
  return (
    <footer className="mx-auto max-w-6xl px-4 pb-28 pt-4 text-xs text-muted md:pb-10">
      <nav aria-label={t("Jeux")} className="flex flex-wrap gap-x-5 gap-y-2 border-t border-line/60 pt-6">
        {GAME_SLUGS.map((g) => (
          <Link key={g} href={`/jeux/${g}`} className="hover:text-ink">{t("Devine le rang {0}", GAME_NAMES[g])}</Link>
        ))}
      </nav>
      <nav aria-label={t("Informations")} className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        {LINKS.map(([href, label]) => (
          <Link key={href} href={href} className="hover:text-ink">{label}</Link>
        ))}
        <LanguageSwitch className="font-semibold text-ink/80 hover:text-ink" />
      </nav>
      <p className="mt-3">
        {t("RankGuess est un projet indépendant, non affilié à Riot Games, Valve, Psyonix ou Epic Games. League of Legends, Valorant, Counter-Strike 2 et Rocket League sont des marques de leurs propriétaires respectifs.")}
      </p>
      {/* Mentions exigées par les règles des éditeurs pour les créations de fans (texte original, non traduit) */}
      <p className="mt-2" lang="en">
        {t("RankGuess was created under Riot Games' \"Legal Jibber Jabber\" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project. Portions of the materials used are trademarks and/or copyrighted works of Epic Games, Inc. All rights reserved by Epic. This material is not official and is not endorsed by Epic.")}
      </p>
    </footer>
  );
}
