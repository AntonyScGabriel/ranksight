import type { Metadata } from "next";
import { t } from "@/lib/i18n";

/** Lien personnel envoyé à un streamer : pas dans les résultats de recherche */
export const metadata: Metadata = {
  title: t("Tes clips dans RankGuess"),
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
