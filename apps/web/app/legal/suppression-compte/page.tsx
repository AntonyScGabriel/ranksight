import Link from "next/link";
import type { Metadata } from "next";
import { LegalPage, Section } from "@/components/LegalPage";
import { LEGAL, orMissing } from "@/lib/legal";
import { t } from "@/lib/i18n";

export const metadata: Metadata = {
  title: t("Supprimer son compte"),
  description: t("Comment supprimer ton compte RankGuess et ce qu'il advient de tes données."),
};

export default function AccountDeletionPage() {
  return (
    <LegalPage title={t("Supprimer son compte")} current="/legal/suppression-compte">
      <Section title={t("Depuis l'application ou le site")}>
        <ol>
          <li>{t("Connecte-toi à ton compte RankGuess (application Android ou site).")}</li>
          <li>{t("Ouvre ton")} <Link href="/profile">{t("profil")}</Link>.</li>
          <li>{t("Choisis « Supprimer mon compte » et confirme.")}</li>
        </ol>
        <p>{t("La suppression est immédiate et définitive.")}</p>
      </Section>
      <Section title={t("Sans accès à ton compte")}>
        <p>
          {t("Écris-nous depuis la page")} <Link href="/contact">{t("Contact")}</Link> {t("ou à")} {orMissing(LEGAL.email)}{t(", depuis l'adresse email de ton compte, en indiquant ton pseudo. Nous supprimons le compte sous 30 jours au plus et te le confirmons par email.")}
        </p>
      </Section>
      <Section title={t("Ce qui est supprimé")}>
        <ul>
          <li>{t("Pseudo, adresse email, mot de passe (stocké sous forme chiffrée), photo de profil et connexions Google ou Discord.")}</li>
          <li>{t("Amis, messages privés, sessions et appareils connectés, notifications.")}</li>
          <li>{t("Tes clips proposés et leurs vidéos.")}</li>
        </ul>
      </Section>
      <Section title={t("Ce qui est conservé")}>
        <ul>
          <li>{t("Tes réponses aux clips, sans aucun lien avec toi, pour que les statistiques des clips restent justes.")}</li>
          <li>{t("Les preuves d'achat VIP (date, produit, montant, numéro de commande) pendant 10 ans, par obligation comptable.")}</li>
        </ul>
        <p>{t("Le VIP en cours est perdu à la suppression du compte et n'est pas remboursé.")}</p>
      </Section>
    </LegalPage>
  );
}
