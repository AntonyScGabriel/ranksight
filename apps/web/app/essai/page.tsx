import type { Metadata } from "next";
import Link from "next/link";
import { GAME_NAMES, GAME_SLUGS } from "@ranksight/shared";
import { t } from "@/lib/i18n";
import { pageAlternates } from "@/lib/seo";

export const metadata: Metadata = {
  title: t("Essayer sans compte"),
  description: t("Joue tout de suite à RankGuess, sans inscription : les défis d'hier de League of Legends, Valorant, Rocket League et CS2."),
  alternates: pageAlternates("/essai"),
};

/** Essai sans compte : choix du jeu */
export default function TryIndexPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 text-center">
      <p className="hud-label">{t("Sans inscription · rien n'est enregistré")}</p>
      <h1 className="font-display text-4xl font-bold">{t("Essaie RankGuess maintenant")}</h1>
      <p className="text-muted">
        {t("Joue les défis d'hier : regarde le clip, devine le rang du joueur, compare-toi aux autres. Pour jouer ceux d'aujourd'hui et garder tes scores, un compte gratuit suffit.")}
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {GAME_SLUGS.map((g) => (
          <li key={g}>
            <Link href={`/essai/${g}`} className="glass block p-5 font-display text-lg font-semibold transition hover:border-violet">
              {GAME_NAMES[g]} →
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/signup" className="btn-ghost inline-flex">{t("Créer mon compte gratuit")}</Link>
    </div>
  );
}
