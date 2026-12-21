import Link from "next/link";
import type { Metadata } from "next";
import { MIN_AGE } from "@ranksight/shared";
import { LegalPage, Section } from "@/components/LegalPage";
import { LEGAL } from "@/lib/legal";
import { PromoTermsSection } from "./PromoTermsSection";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("Conditions générales d'utilisation") };

export default function CguPage() {
  return (
    <LegalPage title={t("Conditions générales d'utilisation")} current="/legal/cgu">
      <Section title={t("1. Objet")}>
        <p>
          {t("Les présentes conditions encadrent l'utilisation de RankGuess (")}{LEGAL.siteUrl}{t(") et de ses applications mobiles : un jeu gratuit où l'on devine le rang d'un joueur à partir d'un clip vidéo. Créer un compte vaut acceptation de ces conditions. En cas de modification, la nouvelle version est présentée à la connexion et doit être acceptée pour continuer.")}
        </p>
      </Section>
      <Section title={t("2. Compte")}>
        <ul>
          <li>{t("Il faut avoir au moins")} {MIN_AGE} {t("ans pour créer un compte.")}</li>
          <li>{t("Un seul compte par personne. Le pseudo ne doit pas être injurieux, trompeur ni usurper l'identité d'autrui.")}</li>
          <li>{t("Tu es responsable de la confidentialité de ton mot de passe. Active la double authentification si elle t'est proposée.")}</li>
          <li>{t("Un compte créé avec une adresse email est activé quand l'adresse est confirmée (lien envoyé à l'inscription, valable 48 heures).")}</li>
          <li>{t("Tu peux supprimer ton compte à tout moment depuis ton profil.")}</li>
        </ul>
      </Section>
      <Section title={t("3. Règles de jeu et de conduite")}>
        <ul>
          <li>{t("Interdits : triche, exploitation d'une faille, automatisation (robots, scripts), comptes multiples pour fausser les classements.")}</li>
          <li>{t("Interdits dans le chat et les messages : harcèlement, insultes, propos haineux ou discriminatoires, contenus sexuels, spam, publicité, partage d'informations personnelles d'autrui.")}</li>
          <li>{t("Tout joueur peut signaler un message ou un profil, et bloquer un autre joueur.")}</li>
        </ul>
        <p>
          {t("En cas de manquement, l'équipe peut supprimer un contenu, couper l'accès au chat, remettre à zéro les statistiques (faille exploitée, triche), suspendre ou supprimer le compte. Les achats déjà consommés ne sont pas remboursés en cas de sanction pour manquement grave.")}
        </p>
      </Section>
      <Section title={t("4. Clips proposés par les joueurs")}>
        <ul>
          <li>{t("Tu ne proposes que des clips que tu as enregistrés toi-même, ou pour lesquels tu as l'accord de leur auteur et des personnes visibles ou audibles.")}</li>
          <li>{t("Le pseudo, le rang et toute information personnelle doivent être masqués dans la vidéo.")}</li>
          <li>
            {t("En proposant un clip, tu accordes à l'éditeur une licence gratuite, non exclusive et mondiale pour l'héberger, le compresser, l'afficher dans le jeu et le montrer aux autres joueurs, pour toute la durée de sa présence sur RankGuess. Tu peux le retirer à tout moment depuis « Mes clips ».")}
          </li>
          <li>{t("Les clips sont vérifiés avant publication ; l'équipe peut les refuser, les modifier (rang, difficulté) ou les retirer.")}</li>
          <li>{t("Les images des jeux appartiennent à leurs éditeurs ; RankGuess les utilise dans le cadre de leurs règles pour les créations de fans.")}</li>
        </ul>
      </Section>
      {LEGAL.promoTerms && <PromoTermsSection />}
      <Section title={t("5. VIP")}>
        <p>
          {t("Le VIP est un avantage optionnel (bonus d'XP, badge) vendu selon les")} <Link href="/legal/cgv">{t("conditions générales de vente")}</Link>{t(". Il ne donne aucun avantage sur les classements.")}
        </p>
        <p>
          <strong>{t("Parrainage.")}</strong> {t("Chaque joueur dispose d'un lien de parrainage (page Profil). Un nouveau joueur qui s'inscrit avec ce lien, confirme son adresse email et donne ses 10 premières réponses peut recevoir des jours de VIP, ainsi que son parrain dans la limite d'un nombre de filleuls par période de 30 jours ; les durées sont indiquées sur la page Profil. Ces jours de VIP n'ont aucune valeur monétaire et ne sont ni échangeables ni remboursables. Les comptes créés pour profiter du parrainage (faux comptes, comptes multiples) peuvent être suspendus et les jours de VIP obtenus retirés.")}
        </p>
      </Section>
      <Section title={t("6. Disponibilité et responsabilité")}>
        <p>
          {t("Le service est fourni gratuitement, en l'état. L'éditeur fait ses meilleurs efforts pour qu'il soit disponible et sûr, mais peut l'interrompre pour maintenance ou le faire évoluer (modes de jeu, saisons, récompenses). Les classements, niveaux et succès n'ont aucune valeur monétaire.")}
        </p>
      </Section>
      <Section title={t("7. Données personnelles")}>
        <p>{t("Voir la")} <Link href="/legal/confidentialite">{t("politique de confidentialité")}</Link>.</p>
      </Section>
      <Section title={t("8. Droit applicable")}>
        <p>
          {t("Ces conditions sont soumises au droit français. En cas de litige, une solution amiable est recherchée d'abord (page")} <Link href="/contact">{t("Contact")}</Link>{t(") ; à défaut, les tribunaux français sont compétents, sous réserve des règles protectrices applicables aux consommateurs.")}
        </p>
      </Section>
    </LegalPage>
  );
}
