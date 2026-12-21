import type { Metadata } from "next";
import { GAME_NAMES, GAME_SLUGS, type GameSlug } from "@ranksight/shared";

export async function generateMetadata({ params }: { params: Promise<{ game: string }> }): Promise<Metadata> {
  const { game } = await params;
  if (!(GAME_SLUGS as readonly string[]).includes(game)) return {};
  const name = GAME_NAMES[game as GameSlug];
  return {
    title: `Essai gratuit sans compte : devine le rang ${name}`,
    description: `Joue tout de suite, sans inscription, aux défis ${name} d'hier : regarde le clip et devine le rang du joueur.`,
    alternates: { canonical: `/essai/${game}` },
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
