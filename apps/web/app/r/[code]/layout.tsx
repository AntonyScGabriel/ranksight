import type { Metadata } from "next";

/** Lien d'invitation personnel : pas dans les résultats de recherche (un lien par joueur) */
export const metadata: Metadata = {
  title: "Invitation",
  description: "Un ami t'invite sur RankGuess : regarde un clip et devine le rang du joueur.",
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
