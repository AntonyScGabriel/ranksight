import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DAILY_PER_GAME, GAME_NAMES, GAME_SLUGS, SCORE_STEPS, type GameSlug } from "@ranksight/shared";
import { t } from "@/lib/i18n";
import { BRAND, GAME_SEO, SITE_HOME, gameFaq, jsonLd, pageAlternates } from "@/lib/seo";
import { t as tr } from "@/lib/i18n";

/**
 * Page de présentation d'un jeu (/jeux/valorant…) : ce que les joueurs cherchent (« devine le rang Valorant », « guess
 * the rank »), les rangs à deviner, la FAQ et les liens pour jouer. Générée à la construction du site, lisible sans
 * JavaScript par les moteurs de recherche.
 */
export const dynamicParams = false;

export function generateStaticParams() {
  return GAME_SLUGS.map((game) => ({ game }));
}

const isGame = (s: string): s is GameSlug => (GAME_SLUGS as readonly string[]).includes(s);

export async function generateMetadata({ params }: { params: Promise<{ game: string }> }): Promise<Metadata> {
  const { game } = await params;
  if (!isGame(game)) return {};
  const name = GAME_NAMES[game];
  const ranks = GAME_SEO[game].ranks;
  const title = tr("Devine le rang {0} : quiz « guess the rank » gratuit", name);
  const description = tr("Regarde un clip {0} et devine le rang du joueur, de {1} à {2}. {3} défis par jour, mode Infini et duels sur {4}, gratuit.", name, ranks[0], ranks[ranks.length - 1], DAILY_PER_GAME, BRAND);
  return {
    title,
    description,
    keywords: [...GAME_SEO[game].search, `${BRAND} ${name}`, tr("guess the rank"), tr("devine le rang"), tr("quiz gaming")],
    alternates: pageAlternates(`/jeux/${game}`),
    openGraph: { title: `${title} · ${BRAND}`, description, url: `/jeux/${game}` },
  };
}

export default async function GamePage({ params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  if (!isGame(game)) notFound();
  const name = GAME_NAMES[game];
  const seo = GAME_SEO[game];
  const faq = gameFaq(game);
  const structured = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: BRAND, item: SITE_HOME },
        { "@type": "ListItem", position: 2, name: t("Devine le rang {0}", name), item: `${SITE_HOME}/jeux/${game}` },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
  ];

  return (
    <article className="mx-auto max-w-3xl space-y-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured) }} />
      <header className="space-y-5 pt-4">
        <p className="hud-label">
          <Link href="/" className="hover:text-ink">{BRAND}</Link> · {name}
        </p>
        <h1 className="font-display text-4xl font-bold leading-tight tracking-tight md:text-6xl">
          {tr("Devine le rang")} <span className="bg-gradient-to-r from-violet-soft via-violet to-neon bg-clip-text text-transparent">{name}</span>
        </h1>
        <p className="text-lg text-muted">{seo.intro}</p>
        <div className="flex flex-wrap gap-3">
          <Link href={`/play/daily/${game}`} className="btn-primary">{tr("Jouer aux défis")} {name} {tr("du jour")}</Link>
          <Link href="/play/infinite" className="btn-ghost">{tr("Mode Infini →")}</Link>
        </div>
      </header>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          [tr("Regarde"), tr("Un clip {0} de quelques secondes à 1 minute, sans pseudo ni rang affiché.", name)],
          [tr("Devine"), tr("Choisis le rang du joueur, de {0} à {1}.", seo.ranks[0], seo.ranks[seo.ranks.length - 1])],
          [tr("Marque"), tr("{0} points pour le rang exact, {1} à un rang près, {2} à deux rangs.", SCORE_STEPS[0], SCORE_STEPS[1], SCORE_STEPS[2])],
        ].map(([t, d], i) => (
          <div key={t} className="glass p-6">
            <p className="font-mono text-sm text-neon">0{i + 1}</p>
            <h2 className="mt-2 font-display text-xl font-semibold">{t}</h2>
            <p className="mt-1 text-sm text-muted">{d}</p>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-2xl font-semibold">{tr("Les rangs")} {name} {tr("à deviner")}</h2>
        <ol className="flex flex-wrap gap-2">
          {seo.ranks.map((r, i) => (
            <li key={r} className="rounded-full border border-line px-3 py-1.5 text-sm">
              <span className="font-mono text-xs text-muted">{i + 1}.</span> {r}
            </li>
          ))}
        </ol>
        <p className="text-sm text-muted">{seo.tip}</p>
      </section>

      <section className="glass space-y-3 p-6">
        <h2 className="font-display text-2xl font-semibold">{tr("Chaque jour,")} {DAILY_PER_GAME} {tr("clips")} {name}</h2>
        <p className="text-sm text-muted">
          {tr("Les mêmes clips pour tout le monde, une seule tentative par défi : compare ton score à celui de tes amis et grimpe dans le classement de la saison. Envie de plus ? Le mode Infini enchaîne les clips avec 3 vies, et les duels en direct t'opposent à un autre joueur sur les mêmes clips, au même moment.")}
        </p>
        <Link href="/signup" className="btn-ghost inline-flex">{tr("Créer un compte gratuit")}</Link>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-2xl font-semibold">{tr("Questions fréquentes")}</h2>
        {faq.map(([q, a]) => (
          <details key={q} className="rounded-xl border border-line p-4 open:bg-surface-2">
            <summary className="cursor-pointer font-medium">{q}</summary>
            <p className="mt-2 text-sm text-ink/90">{a}</p>
          </details>
        ))}
      </section>

      <nav aria-label={tr("Autres jeux")} className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{tr("Autres jeux")}</h2>
        <ul className="flex flex-wrap gap-2">
          {GAME_SLUGS.filter((g) => g !== game).map((g) => (
            <li key={g}>
              <Link href={`/jeux/${g}`} className="block rounded-full border border-line px-4 py-2 text-sm text-muted transition hover:border-violet hover:text-ink">
                {tr("Devine le rang")} {GAME_NAMES[g]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </article>
  );
}
