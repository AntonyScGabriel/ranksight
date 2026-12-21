import type { Metadata } from "next";
import Link from "next/link";
import { DAILY_PER_GAME, GAME_NAMES, GAME_SLUGS, SCORE_STEPS } from "@ranksight/shared";
import { BRAND, BRAND_ALIASES, SITE_DESCRIPTION, SITE_HOME, SITE_URL, SOCIAL_LINKS, jsonLd, pageAlternates } from "@/lib/seo";
import { t as tr, DATE_LOCALE } from "@/lib/i18n";

export const metadata: Metadata = { alternates: pageAlternates("/"), openGraph: { url: pageAlternates("/").canonical } };

/** Qui est RankGuess, pour Google (fiche du site, nom de marque) et les assistants : site, éditeur, jeu */
const STRUCTURED = [
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_HOME}/#website`,
    name: BRAND,
    alternateName: BRAND_ALIASES,
    url: `${SITE_HOME}/`,
    inLanguage: DATE_LOCALE,
    description: SITE_DESCRIPTION,
    publisher: { "@id": `${SITE_URL}/#organization` },
  },
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: BRAND,
    url: `${SITE_HOME}/`,
    logo: `${SITE_URL}/icon-512.png`,
    ...(SOCIAL_LINKS.length ? { sameAs: SOCIAL_LINKS } : {}),
  },
  {
    "@context": "https://schema.org",
    "@type": "VideoGame",
    name: BRAND,
    url: `${SITE_HOME}/`,
    description: SITE_DESCRIPTION,
    genre: [tr("Quiz"), tr("Jeu de réflexion"), tr("Esport")],
    gamePlatform: [tr("Navigateur web")],
    applicationCategory: "GameApplication",
    operatingSystem: "Tous (navigateur)",
    inLanguage: DATE_LOCALE,
    playMode: [tr("SinglePlayer"), tr("MultiPlayer")],
    image: `${SITE_URL}/opengraph-image.png`,
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR", availability: "https://schema.org/InStock" },
    publisher: { "@id": `${SITE_URL}/#organization` },
  },
];

export default function Home() {
  return (
    <div className="space-y-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(STRUCTURED) }} />
      <section className="grid items-center gap-10 pt-6 md:grid-cols-[1.1fr_0.9fr] md:pt-16">
        <div className="animate-rise space-y-6">
          <p className="hud-label">{BRAND} · {DAILY_PER_GAME} {tr("défis par jeu chaque jour")}</p>
          <h1 className="font-display text-5xl font-bold leading-[0.95] tracking-tight md:text-7xl">
            {tr("Tu crois savoir")}
            <br />
            <span className="bg-gradient-to-r from-violet-soft via-violet to-neon bg-clip-text text-transparent">{tr("jauger un joueur ?")}</span>
          </h1>
          <p className="max-w-md text-lg text-muted">
            {tr("Quelques secondes de gameplay. Un rang à deviner. Chaque jour, 3 clips League of Legends, Valorant, Rocket League et Counter-Strike 2, les mêmes pour tout le monde.")}
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/play/daily" className="btn-primary">{tr("Défis du jour")}</Link>
            <Link href="/essai" className="btn-ghost">{tr("Essayer sans compte")}</Link>
            <Link href="/play/infinite" className="btn-ghost">{tr("Mode Infini →")}</Link>
          </div>
        </div>

        <div className="glass animate-glow relative aspect-video overflow-hidden">
          <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-surface-2 to-abyss">
            <span className="font-display text-6xl font-bold text-white/10">?</span>
          </div>
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between p-4">
            <span className="hud-label">{tr("Quel est son rang ?")}</span>
            <span className="rounded-md bg-violet/20 px-2 py-1 font-mono text-xs text-violet-soft">0:30</span>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          [tr("Regarde"), tr("Un clip de quelques secondes à 1 minute, sans pseudo ni rang affiché.")],
          [tr("Devine"), tr("Choisis le rang du joueur sur l'échelle du jeu.")],
          [tr("Marque"), tr("{0} points pour le rang exact, {1} à un rang près, {2} à deux rangs. Au-delà, c'est zéro.", SCORE_STEPS[0], SCORE_STEPS[1], SCORE_STEPS[2])],
        ].map(([t, d], i) => (
          <div key={t} className="glass p-6">
            <p className="font-mono text-sm text-neon">0{i + 1}</p>
            <h3 className="mt-2 font-display text-xl font-semibold">{t}</h3>
            <p className="mt-1 text-sm text-muted">{d}</p>
          </div>
        ))}
      </section>

      <section className="glass flex flex-col items-start justify-between gap-4 p-6 md:flex-row md:items-center">
        <div>
          <h2 className="font-display text-xl font-semibold">{tr("Tu as un clip qui vaut le détour ?")}</h2>
          <p className="text-sm text-muted">{tr("Propose-le : une fois validé, il rejoint les défis de la communauté.")}</p>
        </div>
        <Link href="/submit" className="btn-ghost">{tr("Proposer un clip")}</Link>
      </section>

      <section>
        <h2 className="hud-label mb-4">{tr("Jeux disponibles")}</h2>
        <ul className="flex flex-wrap gap-2">
          {GAME_SLUGS.map((slug) => (
            <li key={slug}>
              <Link href={`/jeux/${slug}`} className="block rounded-full border border-line px-4 py-2 text-sm text-muted transition hover:border-violet hover:text-ink">
                {tr("Devine le rang")} {GAME_NAMES[slug]}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="max-w-3xl space-y-3 text-sm text-muted">
        <h2 className="font-display text-xl font-semibold text-ink">{tr("C'est quoi,")} {BRAND} ?</h2>
        <p>
          {BRAND} {tr("est un jeu de quiz gaming gratuit, en français : le principe du « guess the rank » des streamers et youtubeurs, en jeu. Tu regardes un vrai clip de League of Legends, Valorant, Rocket League ou Counter-Strike 2, sans pseudo ni rang affiché, et tu devines le rang du joueur. Plus tu es proche, plus tu marques de points.")}
        </p>
        <p>
          {tr("Chaque jour,")} {DAILY_PER_GAME} {tr("défis par jeu, les mêmes pour tout le monde, pour comparer ton œil à celui de tes amis. Tu peux aussi enchaîner les clips en mode Infini, affronter d'autres joueurs en duel en direct, créer des salons et des tournois entre amis, et grimper dans les classements de la saison.")} <Link href="/how-to-play" className="text-ink underline">{tr("Comment jouer")}</Link> ·{" "}
          <Link href="/faq" className="text-ink underline">{tr("Questions fréquentes")}</Link>
        </p>
      </section>
    </div>
  );
}
