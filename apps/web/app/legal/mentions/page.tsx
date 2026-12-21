import Link from "next/link";
import type { Metadata } from "next";
import { LegalPage, Section } from "@/components/LegalPage";
import { LEGAL, orMissing } from "@/lib/legal";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("Mentions légales") };

export default function MentionsPage() {
  return (
    <LegalPage title={t("Mentions légales")} current="/legal/mentions">
      <Section title={t("Éditeur du site")}>
        <ul>
          <li>{t("Nom ou raison sociale :")} {orMissing(LEGAL.publisherName)}</li>
          <li>{t("Statut :")} {orMissing(LEGAL.publisherStatus)}</li>
          <li>{t("Adresse :")} {orMissing(LEGAL.address)}</li>
          <li>{t("Email :")} {orMissing(LEGAL.email)}</li>
          <li>{t("SIRET :")} {orMissing(LEGAL.siret)}</li>
          <li>{LEGAL.vatNote}</li>
          <li>{t("Directeur de la publication :")} {orMissing(LEGAL.director)}</li>
        </ul>
      </Section>
      <Section title={t("Hébergement")}>
        <ul>
          <li>{t("Hébergeur :")} {orMissing(LEGAL.hostName)}</li>
          <li>{t("Adresse :")} {orMissing(LEGAL.hostAddress)}</li>
          <li>{t("Contact :")} {orMissing(LEGAL.hostContact)}</li>
        </ul>
      </Section>
      <Section title={t("Propriété intellectuelle")}>
        <p>
          {t("Le nom RankGuess, la charte graphique, les emblèmes de rang par défaut et le code du site appartiennent à l'éditeur. League of Legends et Valorant sont des marques de Riot Games, Inc. ; Counter-Strike 2 est une marque de Valve Corporation ; Rocket League est une marque de Psyonix LLC (Epic Games). RankGuess est un projet indépendant, ni approuvé ni sponsorisé par ces éditeurs.")}
        </p>
        <p lang="en">
          {t("RankGuess was created under Riot Games' \"Legal Jibber Jabber\" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.")}
        </p>
        <p lang="en">
          {t("Portions of the materials used are trademarks and/or copyrighted works of Epic Games, Inc. All rights reserved by Epic. This material is not official and is not endorsed by Epic.")}
        </p>
        <p>
          {t("Les clips proposés par les joueurs restent la propriété de leurs auteurs, qui accordent à RankGuess une licence d'utilisation décrite dans les")} <Link href="/legal/cgu">{t("conditions d'utilisation")}</Link>{t(". Pour signaler un contenu qui porte atteinte à vos droits, écrivez-nous via la page")} <Link href="/contact">{t("Contact")}</Link> {t("en précisant le clip concerné : il sera retiré rapidement.")}
        </p>
      </Section>
      <Section title={t("Signaler un contenu illicite")}>
        <p>
          {t("Chaque clip, message et profil peut être signalé depuis le jeu. Vous pouvez aussi nous écrire via la page")} <Link href="/contact">{t("Contact")}</Link>{t(". Les signalements sont examinés par l'équipe de modération.")}
        </p>
      </Section>
    </LegalPage>
  );
}
