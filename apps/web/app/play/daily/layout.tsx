import type { Metadata } from "next";
import { t } from "@/lib/i18n";

/** Titre et description de la page dans les résultats de recherche (la page elle-même s'affiche dans le navigateur) */
export const metadata: Metadata = {
  title: t("Défis du jour"),
  description: t("Les 3 défis du jour par jeu sur RankGuess : regarde un clip League of Legends, Valorant, Rocket League ou CS2 et devine le rang du joueur. Les mêmes clips pour tout le monde."),
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
