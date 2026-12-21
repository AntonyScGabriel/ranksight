import Link from "next/link";
import { PROMO_REMOVAL_DAYS, PROMO_TERMS_VERSION } from "@ranksight/shared";
import { Section } from "@/components/LegalPage";
import { t } from "@/lib/i18n";

/**
 * Vidéos promotionnelles « Devine le rang » : texte validé (version 2 du projet relu par le juriste). Publié seulement
 * quand l'option est ouverte aux joueurs (PROMO_CONSENT_ENABLED=true au moment de la construction du site).
 */
export function PromoTermsSection() {
  return (
    <Section title={t("4 bis. Vidéos promotionnelles « Devine le rang » (facultatif)")}>
      <p className="text-xs text-muted">{t("Version des conditions :")} {PROMO_TERMS_VERSION}</p>
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          <strong>{t("Qui utilise les clips.")}</strong> {t("Le bénéficiaire de l'autorisation est l'éditeur du site, identifié dans les")}{" "}
          <Link href="/legal/mentions">{t("mentions légales")}</Link> {t("(ci-après « l'éditeur »).")}
        </li>
        <li>
          <strong>{t("Objet.")}</strong> {t("L'éditeur publie sur les comptes officiels de RankSight des vidéos courtes au format « Devine le rang » : le clip est présenté, les spectateurs sont invités à deviner le rang du joueur, puis le rang réel est révélé.")}
        </li>
        <li>
          <strong>{t("Un accord facultatif, explicite et séparé.")}</strong> {t("Un clip n'est utilisé que si son auteur a donné son accord : en cochant lui-même la case prévue, à l'envoi du clip ou plus tard dans « Mes clips », ou, s'il a donné son accord par écrit à l'éditeur (message, email) pour ce clip, lorsqu'un administrateur l'enregistre avec la preuve de cet accord. L'auteur en est alors informé par email et peut le retirer à tout moment, comme un accord coché lui-même. La case n'est jamais cochée par défaut. Refuser, ou ne rien cocher, ne change rien à la publication du clip dans le jeu, à ton compte ni à tes avantages. Chaque accord est enregistré avec sa date et la version des présentes conditions. Un clip proposé par un lien (YouTube, Medal) ou ajouté par l'équipe de RankSight n'est jamais utilisé : l'équipe ne peut pas donner d'accord à la place de l'auteur.")}
        </li>
        <li>
          <strong>{t("Ce que tu autorises.")}</strong> {t("En donnant ton accord pour un clip, tu accordes à l'éditeur une licence gratuite et non exclusive, limitée aux utilisations suivantes : reproduire le clip dans des vidéos « Devine le rang » ; l'adapter à ce format (découpage, recadrage vertical, ralenti ou arrêt sur image, ajout de textes, d'un compte à rebours, d'une musique libre de droits ou autorisée, du logo RankSight, du nom du jeu et du rang validé par la modération ; floutage, coupure ou remplacement du son si nécessaire) ; et diffuser ces vidéos en publications organiques, c'est-à-dire non sponsorisées, sur les comptes officiels de RankSight sur TikTok, YouTube Shorts et Instagram Reels uniquement.")}
        </li>
        <li>
          <strong>{t("Ce que tu n'autorises pas.")}</strong> {t("Aucune publicité payante (vidéo sponsorisée, promotion payante d'une publication, campagne publicitaire) : elle demanderait un nouvel accord, distinct et explicite. Aucun autre réseau ou support que ceux cités ci-dessus. Aucune vente ni cession du clip à un tiers. Tu restes propriétaire de ton clip.")}
        </li>
        <li>
          <strong>{t("Autres personnes et éléments présents dans le clip.")}</strong> {t("Ton accord ne vaut que pour tes propres droits : il ne remplace pas l'accord des autres personnes visibles ou audibles (coéquipiers, adversaires, voix en vocal, pseudos affichés…). Avant toute vidéo, l'équipe vérifie le clip : voix et conversations, pseudos, identifiants, messages du chat, comptes et autres informations visibles ou audibles, musiques, images ou autres éléments protégés. Masquer un pseudo ne suffit pas à rendre une personne non identifiable. Si une autorisation nécessaire manque, l'équipe coupe le son, floute ou retire l'élément concerné, ou renonce à utiliser le clip. La présence d'une musique ou d'un élément protégé dans un clip ne donne aucun droit à l'éditeur sur cet élément. Les images des jeux restent la propriété de leurs éditeurs et sont utilisées dans le respect de leurs règles pour les contenus créés par les joueurs.")}
        </li>
        <li>
          <strong>{t("Ce qui n'apparaît jamais.")}</strong> {t("Les vidéos n'affichent jamais ton pseudo RankSight, ton adresse email, ta région ni tes informations de compte. Elles indiquent seulement le jeu et le rang validé par la modération.")}
        </li>
        <li>
          <strong>{t("Tes garanties.")}</strong> {t("En donnant ton accord, tu confirmes que tu es l'auteur du clip, ou que son auteur t'a autorisé à le proposer, et que le clip respecte la section 4. Tu n'as pas à garantir l'accord des autres personnes présentes : leur cas est traité au point 6.")}
        </li>
        <li>
          <strong>{t("Retrait de ton accord.")}</strong> {t("Tu peux retirer ton accord à tout moment, sans justification, en décochant la case dans « Mes clips ». L'accord prend fin aussi si tu supprimes le clip ou ton compte, ou si la modération refuse le clip ou le retire de la publication. À la fin de l'accord, le clip n'est plus transmis à l'outil de production et n'est plus jamais utilisé dans une nouvelle vidéo ; les vidéos en préparation qui l'utilisent sont abandonnées et leurs fichiers supprimés ; l'éditeur supprime de ses comptes officiels les vidéos déjà publiées qui utilisent ce clip, dans un délai de")} {PROMO_REMOVAL_DAYS} {t("jours au plus.")}
        </li>
        <li>
          <strong>{t("Copies faites par des tiers.")}</strong> {t("L'éditeur ne contrôle pas les réseaux sociaux. Une vidéo supprimée de ses comptes peut avoir été téléchargée, copiée ou republiée par d'autres : l'éditeur ne peut pas garantir la suppression de ces copies. Sur demande, il t'aide à faire un signalement auprès du réseau concerné.")}
        </li>
        <li>
          <strong>{t("Engagements de l'éditeur.")}</strong> {t("N'utiliser que des clips acceptés par la modération, vérifiés au sens du point 6 et dont l'auteur a donné son accord, avec le rang validé par la modération ; vérifier que l'accord est toujours valable avant chaque nouvelle vidéo et avant chaque publication ; tenir compte d'un retrait sans délai pour toute nouvelle production et supprimer les vidéos publiées dans le délai du point 9 ; conserver la trace des accords, des retraits, des utilisations, des publications et des suppressions, et te la communiquer sur demande ; traiter rapidement toute demande de retrait d'une vidéo envoyée via la page")}{" "}
          <Link href="/contact">{t("Contact")}</Link>{t(", la tienne, celle d'une personne présente dans le clip ou celle d'un ayant droit. Aucune rémunération n'est due pour l'utilisation d'un clip, et l'éditeur ne s'engage pas à publier un clip donné.")}
        </li>
        <li>
          <strong>{t("Version des conditions.")}</strong> {t("Chaque accord est lié à la version des présentes conditions en vigueur au moment où il est donné. Si elles changent de façon importante, l'accord à la nouvelle version est redemandé avant toute nouvelle utilisation.")}
        </li>
      </ol>
    </Section>
  );
}
