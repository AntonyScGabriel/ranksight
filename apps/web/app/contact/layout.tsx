import type { Metadata } from "next";
import { t } from "@/lib/i18n";

/** Titre et description de la page dans les résultats de recherche (la page elle-même s'affiche dans le navigateur) */
export const metadata: Metadata = {
  title: t("Contact"),
  description: t("Contacter l'équipe RankGuess : question, problème, partenariat ou demande de retrait d'un clip."),
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
