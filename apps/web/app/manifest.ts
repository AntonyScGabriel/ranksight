import type { MetadataRoute } from "next";
import { BASE_PATH, LOCALE, t } from "@/lib/i18n";

/** Site installable sur l'écran d'accueil du téléphone ou de l'ordinateur */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: t("{0} — Devine le rang", "RankGuess"),
    short_name: t("RankGuess"),
    description: t("Regarde un clip, devine le rang du joueur, bats tes amis."),
    start_url: `${BASE_PATH}/play/daily`,
    scope: `${BASE_PATH}/`,
    display: "standalone",
    background_color: "#07060b",
    theme_color: "#07060b",
    lang: LOCALE,
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
