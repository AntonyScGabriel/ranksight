import type { Metadata } from "next";
import Link from "next/link";
import { scoreTable, VERSUS_ROUND_SEC, VERSUS_ROUNDS } from "@ranksight/shared";
import { LegalPage, Section } from "@/components/LegalPage";
import { t } from "@/lib/i18n";
import { pageAlternates } from "@/lib/seo";

export const metadata: Metadata = {
  title: t("Comment jouer"),
  description: t("Regarde un clip, devine le rang du joueur : défis du jour, mode Infini, duels en direct, saisons et succès."),
  alternates: pageAlternates("/how-to-play"),
};

export default function HowToPlayPage() {
  const table = scoreTable();
  return (
    <LegalPage title={t("Comment jouer")}>
      <p className="text-sm text-muted">{t("Regarde un clip de League of Legends, Valorant, Rocket League ou Counter-Strike 2, puis devine le rang du joueur.")}</p>
      <Section title={t("Le barème")}>
        <p>
          {t("Rang exact :")} {table[0]} {t("points · 1 rang d'écart :")} {table[1]} {t("· 2 rangs d'écart :")} {table[2]} {t("· au-delà : 0. L'écart se compte sur l'échelle des rangs du jeu.")}
        </p>
      </Section>
      <Section title={t("Les modes")}>
        <ul>
          <li><strong>{t("Défis du jour")}</strong> {t(": 3 clips par jeu, les mêmes pour tout le monde, une seule tentative par clip. Nouveaux défis chaque jour à minuit (UTC).")}</li>
          <li><strong>{t("Infini")}</strong> {t(": des clips à la suite, 3 vies, difficulté croissante.")}</li>
          <li><strong>{t("Duels en direct")}</strong> {t(": contre un joueur au hasard ou un ami,")} {VERSUS_ROUNDS} {t("clips en même temps,")} {VERSUS_ROUND_SEC} {t("secondes par manche (plus pour un clip long). Le meilleur total gagne.")}</li>
        </ul>
      </Section>
      <Section title={t("Progression")}>
        <ul>
          <li>{t("Chaque réponse rapporte de l'XP ; les niveaux montent avec.")}</li>
          <li>{t("Séries : jours joués d'affilée et rangs exacts d'affilée.")}</li>
          <li>{t("Classements du jour, de la semaine, de la saison (dates annoncées dans l'onglet Saison) et de tous les temps, globaux ou entre amis.")}</li>
          <li>{t("Succès à débloquer dans « Mes succès ».")}</li>
        </ul>
      </Section>
      <Section title={t("Proposer tes clips")}>
        <p>
          {t("Envoie un clip de 5 secondes à 1 minute avec ton vrai rang (« Proposer un clip »). Masque ton pseudo et ton rang à l'écran. L'équipe le vérifie, puis il peut tomber en défi du jour pour tout le monde.")}
        </p>
      </Section>
      <p><Link href="/play/daily" className="btn-primary inline-flex">{t("Jouer maintenant")}</Link></p>
    </LegalPage>
  );
}
