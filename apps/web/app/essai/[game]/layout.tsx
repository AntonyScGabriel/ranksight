import type { Metadata } from "next";
import { GAME_NAMES, GAME_SLUGS, type GameSlug } from "@ranksight/shared";
import { t } from "@/lib/i18n";
import { pageAlternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ game: string }> }): Promise<Metadata> {
  const { game } = await params;
  if (!(GAME_SLUGS as readonly string[]).includes(game)) return {};
  const name = GAME_NAMES[game as GameSlug];
  return {
    title: t("Essai gratuit sans compte : devine le rang {0}", name),
    description: t("Joue tout de suite, sans inscription, aux défis {0} d'hier : regarde le clip et devine le rang du joueur.", name),
    alternates: pageAlternates(`/essai/${game}`),
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
