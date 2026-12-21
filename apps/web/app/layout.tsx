import type { Metadata, Viewport } from "next";
import { AccountGates } from "@/components/AccountGates";
import { Footer } from "@/components/Footer";
import { ErrorReporting } from "@/components/ErrorReporting";
import { Header } from "@/components/Header";
import { AnnouncementBar } from "@/components/AnnouncementBar";
import { ChatProvider } from "@/lib/chat";
import { ConfirmProvider } from "@/lib/confirm";
import { SessionProvider } from "@/lib/session";
import { BRAND, SITE_DESCRIPTION } from "@/lib/seo";
// Polices hébergées avec le site (aucune requête vers Google Fonts : rien n'est transmis à un tiers)
import "@fontsource/chakra-petch/500.css";
import "@fontsource/chakra-petch/600.css";
import "@fontsource/chakra-petch/700.css";
import "@fontsource/inter-tight/400.css";
import "@fontsource/inter-tight/500.css";
import "@fontsource/inter-tight/600.css";
import "@fontsource/jetbrains-mono/500.css";
import "./globals.css";
import { LOCALE, OG_LOCALE, t } from "@/lib/i18n";
import { LanguageSuggest } from "@/components/LanguageSuggest";

/**
 * Pas d'adresse canonique ici : elle serait héritée par toutes les pages et leur ferait désigner l'accueil comme page
 * officielle (Google ignore alors les autres pages). Chaque page indexée déclare la sienne.
 */
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: t("{0} — Devine le rang des joueurs (LoL, Valorant, Rocket League, CS2)", BRAND), template: t("%s · {0}", BRAND) },
  applicationName: BRAND,
  keywords: [
    BRAND, t("rank guess"), t("guess the rank"), t("devine le rang"), t("deviner le rang"), t("guess the elo"), t("quiz gaming"), t("jeu de quiz"), "rankdle",
    t("League of Legends"), t("Valorant"), t("Rocket League"), t("Counter-Strike 2"),
  ],
  description: SITE_DESCRIPTION,
  // Aperçu des liens partagés (Discord, X, WhatsApp…) : image app/opengraph-image.png
  openGraph: { type: "website", siteName: BRAND, locale: OG_LOCALE, alternateLocale: LOCALE === "en" ? ["fr_FR"] : ["en_US"], title: t("{0} — Devine le rang", BRAND), description: SITE_DESCRIPTION },
  twitter: { card: "summary_large_image" },
  // Propriété du site dans Google Search Console et Bing Webmaster Tools (codes facultatifs, fournis à la construction)
  verification: {
    ...(process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : {}),
    ...(process.env.BING_SITE_VERIFICATION ? { other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION } } : {}),
  },
};

export const viewport: Viewport = { themeColor: "#07060b" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={LOCALE}>
      <body className="min-h-dvh">
        <SessionProvider>
          <ConfirmProvider>
            <ChatProvider>
              <Header />
              <LanguageSuggest />
              <AnnouncementBar />
              <AccountGates />
              <main className="mx-auto max-w-6xl px-4 pb-10 pt-8">{children}</main>
              <Footer />
              <ErrorReporting />
            </ChatProvider>
          </ConfirmProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
