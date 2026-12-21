import Link from "next/link";
import type { Metadata } from "next";
import { LegalPage, Section } from "@/components/LegalPage";
import { LEGAL, orMissing } from "@/lib/legal";
import { PromoPrivacyRows, PromoRetentionItems } from "./PromoPrivacy";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("Politique de confidentialité") };

export default function PrivacyPage() {
  return (
    <LegalPage title={t("Politique de confidentialité")} current="/legal/confidentialite">
      <Section title={t("Responsable du traitement")}>
        <p>{orMissing(LEGAL.publisherName)}, {orMissing(LEGAL.address)} {t("— contact :")} {orMissing(LEGAL.email)}.</p>
      </Section>
      <Section title={t("Données collectées et utilisation")}>
        <table>
          <thead><tr><th>{t("Données")}</th><th>{t("Pourquoi")}</th><th>{t("Base légale")}</th></tr></thead>
          <tbody>
            <tr><td>{t("Pseudo, email, mot de passe (stocké haché, jamais en clair), photo de profil (envoyée par toi, sans métadonnées, ou avatar Google ou Discord)")}</td><td>{t("Créer et sécuriser ton compte")}</td><td>{t("Contrat (CGU)")}</td></tr>
            <tr><td>{t("Réponses, scores, séries, succès, duels, titres et badges")}</td><td>{t("Faire fonctionner le jeu et les classements")}</td><td>{t("Contrat")}</td></tr>
            <tr><td>{t("Messages du chat et messages privés")}</td><td>{t("Discuter entre joueurs, modérer")}</td><td>{t("Contrat, intérêt légitime (sécurité)")}</td></tr>
            <tr><td>{t("Clips proposés (vidéo, pseudo en jeu, plateforme, région)")}</td><td>{t("Publier tes clips après vérification")}</td><td>{t("Contrat")}</td></tr>
            <tr><td>{t("Streamers partenaires : identifiant et nom de la chaîne Twitch, clips choisis, date de l'accord (le jeton Twitch n'est gardé que 30 minutes, puis retiré)")}</td><td>{t("Récupérer les clips choisis, prouver l'accord, créditer la chaîne")}</td><td>{t("Consentement")}</td></tr>
            <tr><td>{t("Suggestions envoyées et réponses de l'équipe")}</td><td>{t("Améliorer RankGuess, te répondre")}</td><td>{t("Intérêt légitime")}</td></tr>
            <tr><td>{t("Adresse IP, appareil, journaux de connexion")}</td><td>{t("Sécurité, lutte contre la triche et les abus")}</td><td>{t("Intérêt légitime, obligation légale")}</td></tr>
            <tr><td>{t("Achats VIP (montant, date ; jamais les données de carte)")}</td><td>{t("Vente et comptabilité")}</td><td>{t("Contrat, obligation légale")}</td></tr>
            <tr><td>{t("Jeton de notification du téléphone")}</td><td>{t("T'envoyer les notifications que tu as acceptées")}</td><td>{t("Consentement")}</td></tr>
            {LEGAL.promoTerms && <PromoPrivacyRows />}
          </tbody>
        </table>
        <p>{t("Aucune donnée n'est vendue. Aucune publicité ciblée ni outil de mesure d'audience tiers.")}</p>
      </Section>
      <Section title={t("Durées de conservation")}>
        <ul>
          <li>{t("Compte : tant qu'il est actif. À la suppression, il est anonymisé immédiatement (pseudo, email, connexions effacés) ; les réponses restent dans les statistiques des clips, sans lien avec toi.")}</li>
          <li>{t("Clips refusés : vidéo supprimée 14 jours après le refus. Clips retirés : vidéo supprimée immédiatement.")}</li>
          <li>{t("Suggestions : tant que le compte est actif (tu peux retirer une suggestion pas encore traitée) ; supprimées avec le compte.")}</li>
          <li>{t("Photo de profil : supprimée dès que tu la changes ou la retires, ou à la suppression du compte.")}</li>
          <li>{t("Journaux de connexion et de modération : 1 an.")}</li>
          <li>{t("Données de facturation : 10 ans (obligation comptable).")}</li>
          {LEGAL.promoTerms && <PromoRetentionItems />}
        </ul>
      </Section>
      <Section title={t("Destinataires et sous-traitants")}>
        <ul>
          <li>{t("Hébergement :")} {orMissing(LEGAL.hostName)}.</li>
          <li>{t("Stockage des vidéos : Cloudflare (R2).")}</li>
          <li>{t("Paiement : Stripe (achats VIP sur le site) et Google Play (achats dans l'application Android). RankGuess reçoit seulement la preuve d'achat (numéro de commande, produit, date), jamais tes données bancaires.")}</li>
          <li>{t("Envoi des emails : le prestataire d'emails de l'éditeur.")}</li>
          <li>{t("Connexion facultative avec Google ou Discord, selon leurs propres politiques.")}</li>
          <li>{t("Suivi des erreurs techniques (sans données personnelles), s'il est activé.")}</li>
        </ul>
        <p>{t("Certains prestataires peuvent traiter des données hors de l'Union européenne, encadrés par les clauses contractuelles types de la Commission européenne.")}</p>
      </Section>
      <Section title={t("Tes droits")}>
        <p>
          {t("Accès, rectification, effacement, limitation, opposition, portabilité, et directives après décès. Tu peux supprimer ton compte toi-même depuis ton profil. Pour exercer tes autres droits : page")} <Link href="/contact">{t("Contact")}</Link> {t("ou")} {orMissing(LEGAL.email)}{t(". Tu peux introduire une réclamation auprès de la CNIL (")}<a href="https://www.cnil.fr">{t("cnil.fr")}</a>).
        </p>
      </Section>
      <Section title={t("Sécurité")}>
        <p>
          {t("Connexions chiffrées (HTTPS), mots de passe hachés (scrypt), double authentification pour l'équipe, secrets chiffrés en base, accès de l'équipe journalisés, sauvegardes régulières.")}
        </p>
      </Section>
    </LegalPage>
  );
}
