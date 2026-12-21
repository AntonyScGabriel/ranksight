import type { Metadata } from "next";
import { t } from "@/lib/i18n";

/** Titre et description de la page dans les résultats de recherche (la page elle-même s'affiche dans le navigateur) */
export const metadata: Metadata = {
  title: t("Mode Infini"),
  description: t("Mode Infini de RankGuess : enchaîne les clips et devine le rang des joueurs, 3 vies, difficulté croissante. Bats ton record."),
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
