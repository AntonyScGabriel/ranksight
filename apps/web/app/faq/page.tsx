import Link from "next/link";
import type { Metadata } from "next";
import { MIN_AGE } from "@ranksight/shared";
import { LegalPage } from "@/components/LegalPage";
import { BRAND, jsonLd, pageAlternates } from "@/lib/seo";
import { t } from "@/lib/i18n";

export const metadata: Metadata = {
  title: t("Questions fréquentes"),
  description: t("Tout sur {0}, le jeu où l'on devine le rang des joueurs : gratuit ou non, défis du jour, duels, clips, VIP, compte.", BRAND),
  alternates: pageAlternates("/faq"),
};

const QA: [string, React.ReactNode][] = [
  [t("Qu'est-ce que {0} ?", BRAND), t("{0} est un jeu de quiz gaming gratuit : tu regardes un clip de gameplay de League of Legends, Valorant, Rocket League ou Counter-Strike 2 et tu devines le rang du joueur. Chaque jour, 3 défis par jeu, les mêmes pour tout le monde, plus un mode Infini, des duels en direct et des classements.", BRAND)],
  [t("RankGuess est-il gratuit ?"), t("Oui pour l'essentiel : deviner le rang (défis du jour, Infini), les duels classés et le classement compétitif, « Jouer maintenant », les salons gratuits par défaut et la participation à tous les salons et aux tournois sur invitation sont gratuits. Le VIP, optionnel, ajoute un bonus d'XP, un badge, Plus haut / Plus bas et la création de salons (publics ou privés, tous les modes et réglages) et de tournois. Il n'apporte aucun point au classement compétitif.")],
  [t("Faut-il être VIP pour jouer dans un salon ?"), <>{t("Non. Rejoindre un salon public ou privé, y jouer, voir les résultats et même devenir hôte est gratuit, et le serveur garde toujours deux salons publics gratuits par mode ; « Jouer maintenant » t'en trouve un en un clic. Seule la")} <strong>{t("création")}</strong> {t("d'un salon (public ou privé, avec mort subite ou non) est réservée aux VIP. Si le créateur part, n'importe quel joueur reprend le salon, et une partie commencée va toujours jusqu'au bout. Voir les")} <Link href="/rooms">{t("salons")}</Link>.</>],
  [t("Quelles parties comptent pour le classement compétitif ?"), <>{t("Uniquement les duels « au hasard ». Les duels entre amis, les salons publics ou privés et les tournois ne changent jamais ta cote. Tout le monde commence à 500 points ; à la fin de chaque saison, ta cote repart au seuil du rang atteint. Voir le")} <Link href="/ranked">{t("classement compétitif")}</Link>.</>],
  [t("À partir de quel âge peut-on jouer ?"), t("Il faut avoir au moins {0} ans pour créer un compte.", MIN_AGE)],
  [t("Je n'ai pas reçu l'email de confirmation."), t("Vérifie tes courriers indésirables, puis utilise « Renvoyer l'email » sur la fenêtre de confirmation. Adresse mal saisie ? « Mauvaise adresse ? » permet de la corriger. Le lien est valable 48 heures ; le compte est activé dès qu'il est ouvert.")],
  [t("Pourquoi je ne peux pas écrire dans le chat ?"), t("Il faut d'abord confirmer ton adresse email. Si l'équipe a suspendu ton accès au chat, la date de fin est indiquée quand tu essaies d'écrire.")],
  [t("Mon compte est bloqué après plusieurs essais de mot de passe."), t("Par sécurité, il est verrouillé 15 minutes après 10 mots de passe incorrects. Utilise « Mot de passe oublié » si besoin.")],
  [t("Comment proposer un clip ?"), <>{t("Depuis « Proposer un clip » : vidéo de 5 secondes à 1 minute, ton vrai rang, et ton pseudo en jeu (montré aux joueurs après leur réponse). Masque ton pseudo et ton rang dans la vidéo. Détails dans les")} <Link href="/legal/cgu">{t("conditions d'utilisation")}</Link>.</>],
  [t("Mon clip a été refusé, pourquoi ?"), t("La raison est indiquée dans « Mes clips ». Le plus souvent : rang visible à l'écran, vidéo trop courte ou illisible.")],
  [t("Quelqu'un m'insulte, que faire ?"), t("Sur son profil ou sur le message : « Signaler » prévient l'équipe, « Bloquer » coupe tout contact (messages, demandes d'ami, duels).")],
  [t("Le VIP se rembourse-t-il ?"), <>{t("Le VIP étant activé immédiatement, le droit de rétractation ne s'applique pas une fois activé (voir les")} <Link href="/legal/cgv">{t("CGV")}</Link>{t("). En cas de problème d'activation, contacte-nous. Un achat fait dans l'application Android peut aussi être remboursé par Google Play, selon ses règles : les jours de VIP correspondants sont alors retirés.")}</>],
  [t("Où acheter le VIP ?"), t("Sur le site (carte bancaire) ou dans l'application Android (Google Play). Le VIP est lié à ton compte : il vaut partout.")],
  [t("Comment offrir le VIP à un ami ?"), <>{t("Dans la")} <Link href="/shop">{t("boutique du site")}</Link>{t(", bouton « Offrir » sous le pass choisi : choisis un ami de ta liste (son VIP est activé dès le paiement) ou un code cadeau à lui transmettre.")}</>],
  [t("Comment fonctionne le parrainage ?"), <>{t("Ton lien de parrainage est dans ton")} <Link href="/profile">{t("profil")}</Link>{t(". Un ami qui s'inscrit avec ce lien, confirme son adresse email et donne ses 10 premières réponses reçoit des jours de VIP, et toi aussi (dans une limite d'amis par période de 30 jours). Les comptes créés pour profiter du parrainage sont exclus.")}</>],
  [t("Peut-on jouer sans créer de compte ?"), <>{t("Oui : la page")} <Link href="/essai">{t("Essayer sans compte")}</Link> {t("propose les défis d'hier de chaque jeu. Pour jouer ceux d'aujourd'hui et garder tes scores, il faut un compte gratuit.")}</>],
  [t("J'ai reçu un code cadeau, comment l'utiliser ?"), <>{t("Connecte-toi sur le site, ouvre la")} <Link href="/shop#code-cadeau">{t("boutique")}</Link> {t("et saisis le code (RG-XXXX-XXXX-XXXX) dans « Tu as un code cadeau ? ». Les jours de VIP s'ajoutent tout de suite.")}</>],
  [t("Combien de défis du jour par jour ?"), t("3 clips par jeu, chaque jour, les mêmes pour tout le monde. Chaque défi se joue une seule fois ; ton score du jour additionne tous tes défis.")],
  [t("Puis-je mettre des accents dans mon pseudo ?"), t("Oui : lettres accentuées, chiffres, _ - et . (3 à 20 caractères). Deux pseudos qui ne diffèrent que par les accents ou les majuscules ne peuvent pas coexister.")],
  [t("Comment gagner le titre « Contributeur » ?"), <>{t("Fais accepter le plus de clips pendant la saison : l'onglet « Contributeurs » des")} <Link href="/leaderboard?period=contributors">{t("classements")}</Link> {t("montre le classement en cours. Le premier reçoit le titre à la fin de la saison.")}</>],
  [t("J'ai une idée pour améliorer le jeu."), <>{t("Envoie-la depuis la page")} <Link href="/suggestions">{t("Suggestions")}</Link> {t(": l'équipe lit chaque idée et te répond sur la même page.")}</>],
  [t("Comment obtenir un titre ou un badge ?"), <>{t("En montant de niveau, en débloquant certains succès ou en finissant en haut du classement (ou des contributeurs) d'une saison ; d'autres sont attribués par l'équipe (créateurs de contenu…). La page")} <Link href="/rewards">{t("Récompenses")}</Link> {t("indique pour chacun comment l'obtenir.")}</>],
  [t("Comment supprimer mon compte ?"), <>{t("Depuis ton profil, « Supprimer mon compte ». Tes données personnelles sont effacées immédiatement (détails sur la page")} <Link href="/legal/suppression-compte">{t("Supprimer son compte")}</Link>).</>],
  [t("Une de mes vidéos YouTube, Medal ou TikTok est dans le jeu, comment la retirer ?"), <>{t("Certaines vidéos publiques sont lues avec le lecteur intégré de YouTube, de Medal ou de TikTok (rien n'est copié ni téléchargé) et créditées à leur auteur après chaque réponse. Pour qu'une de tes vidéos soit retirée, écris-nous depuis la page")} <Link href="/contact">{t("Contact")}</Link> {t("avec son lien : elle est retirée rapidement. Supprimer la vidéo ou désactiver son intégration la retire aussi automatiquement.")}</>],
  [t("J'ai trouvé un bug ou une faille."), <>{t("Merci ! Écris-nous via la page")} <Link href="/contact">{t("Contact")}</Link> {t("sans l'exploiter. Exploiter une faille peut entraîner la remise à zéro des statistiques.")}</>],
];

/** Questions à réponse textuelle, décrites aussi en FAQPage pour les moteurs de recherche et les assistants */
const STRUCTURED = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: QA.filter((qa): qa is [string, string] => typeof qa[1] === "string").map(([q, a]) => ({
    "@type": "Question",
    name: q,
    acceptedAnswer: { "@type": "Answer", text: a },
  })),
};

export default function FaqPage() {
  return (
    <LegalPage title={t("Questions fréquentes")}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(STRUCTURED) }} />
      <div className="space-y-3">
        {QA.map(([q, a]) => (
          <details key={q} className="rounded-xl border border-line p-4 open:bg-surface-2">
            <summary className="cursor-pointer font-medium">{q}</summary>
            <div className="mt-2 text-sm text-ink/90">{a}</div>
          </details>
        ))}
      </div>
    </LegalPage>
  );
}
