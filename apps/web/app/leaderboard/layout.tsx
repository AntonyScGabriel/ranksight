import type { Metadata } from "next";

/** Titre et description de la page dans les résultats de recherche (la page elle-même s'affiche dans le navigateur) */
export const metadata: Metadata = {
  title: "Classements",
  description: "Classements RankGuess : meilleurs joueurs du jour, de la semaine et de la saison, par jeu et entre amis. Devine le rang des joueurs et grimpe au sommet.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
