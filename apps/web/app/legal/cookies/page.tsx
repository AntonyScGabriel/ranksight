import type { Metadata } from "next";
import { LegalPage, Section } from "@/components/LegalPage";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("Cookies") };

export default function CookiesPage() {
  return (
    <LegalPage title={t("Cookies")} current="/legal/cookies">
      <Section title={t("Uniquement des cookies nécessaires")}>
        <p>
          {t("RankGuess n'utilise que des cookies indispensables au fonctionnement du site. Ils sont exemptés de consentement (article 82 de la loi Informatique et Libertés) : aucun bandeau n'est donc nécessaire. Aucun cookie publicitaire, de mesure d'audience ou de réseau social.")}
        </p>
        <table>
          <thead><tr><th>{t("Cookie")}</th><th>{t("Rôle")}</th><th>{t("Durée")}</th></tr></thead>
          <tbody>
            <tr><td>{t("rs_access")}</td><td>{t("Garder ta session ouverte (jeton de connexion)")}</td><td>{t("15 minutes, renouvelé")}</td></tr>
            <tr><td>{t("rs_refresh")}</td><td>{t("Renouveler ta session sans te reconnecter")}</td><td>{t("30 jours")}</td></tr>
          </tbody>
        </table>
        <p>
          {t("Les polices de caractères sont hébergées par RankGuess : ta visite n'est pas transmise à un service tiers. Les boutons « Continuer avec Google / Discord » et la page de paiement Stripe ne déposent des cookies que lorsque tu les utilises.")}
        </p>
      </Section>
    </LegalPage>
  );
}
