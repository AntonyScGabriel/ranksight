import type { Metadata } from "next";
import { t } from "@/lib/i18n";

/** Titre et description de la page dans les résultats de recherche (la page elle-même s'affiche dans le navigateur) */
export const metadata: Metadata = {
  title: t("Créer un compte"),
  description: t("Crée ton compte RankGuess gratuit pour enregistrer tes scores, défier tes amis en duel et grimper dans les classements."),
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
