import type { Metadata } from "next";
import { t } from "@/lib/i18n";

/** Lien d'invitation personnel : pas dans les résultats de recherche (un lien par joueur) */
export const metadata: Metadata = {
  title: t("Invitation"),
  description: t("Un ami t'invite sur RankGuess : regarde un clip et devine le rang du joueur."),
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
