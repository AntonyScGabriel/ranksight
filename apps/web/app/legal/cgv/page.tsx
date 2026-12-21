import Link from "next/link";
import type { Metadata } from "next";
import { VIP_PERKS } from "@ranksight/shared";
import { LegalPage, Section } from "@/components/LegalPage";
import { VipPriceTable } from "@/components/VipPriceTable";
import { LEGAL, orMissing } from "@/lib/legal";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("Conditions générales de vente") };

export default function CgvPage() {
  return (
    <LegalPage title={t("Conditions générales de vente")} current="/legal/cgv">
      <Section title={t("1. Vendeur")}>
        <p>
          {orMissing(LEGAL.publisherName)} — {orMissing(LEGAL.publisherStatus)} — {orMissing(LEGAL.address)} {t("— SIRET")} {orMissing(LEGAL.siret)} {t("— contact :")} {orMissing(LEGAL.email)}.
        </p>
      </Section>
      <Section title={t("2. Produits")}>
        <p>{t("Passes VIP, achat unique sans abonnement ni renouvellement automatique :")}</p>
        <VipPriceTable />
        <p>
          {t("Le prix appliqué est toujours celui affiché dans la boutique au moment de la commande. Une modification des prix (dont le début ou la fin d'une promo) ne change pas les commandes déjà payées.")}
        </p>
        <p>{t("Avantages :")} {VIP_PERKS.map((p) => t(p)).join(" ; ")}{t(". Un pass acheté pendant un VIP en cours prolonge sa date de fin.")}</p>
        <p>
          {t("Dans l'application Android, le prix est celui affiché par Google Play au moment de l'achat (dans la monnaie et avec les taxes du pays du compte Google).")}
        </p>
        <p>{LEGAL.vatNote}.</p>
      </Section>
      <Section title={t("3. Commande et paiement")}>
        <p>
          {t("La commande se fait en étant connecté, depuis la boutique du site ou depuis l'application Android. Sur le site, le paiement par carte est traité par Stripe ; dans l'application Android, il est traité par Google Play, selon les conditions de Google. Dans les deux cas, les données bancaires ne transitent jamais par RankGuess. La commande est ferme dès la validation du paiement ; une confirmation est envoyée par email (et par Google pour un achat Google Play).")}
        </p>
      </Section>
      <Section title={t("4. Livraison")}>
        <p>
          {t("Le VIP est activé immédiatement après le paiement sur le compte concerné (le sien ou celui de l'ami à qui il est offert), sur le site et dans l'application. Un code cadeau est affiché dès le paiement et envoyé par email.")}
        </p>
      </Section>
      <Section title={t("5. VIP offert et codes cadeaux")}>
        <p>
          {t("Depuis la boutique du site, un pass peut être offert : à un joueur de sa liste d'amis (le VIP est activé sur son compte dès le paiement et il en est prévenu), ou sous forme de code cadeau remis à l'acheteur, qui le transmet à qui il veut. Un code s'utilise une seule fois, depuis la boutique du site, par un compte à l'adresse email vérifiée ; il n'a pas de date de fin, n'est ni échangeable contre de l'argent ni remboursable une fois utilisé. L'acheteur retrouve son code dans l'historique de ses achats ; il lui appartient de le garder pour lui jusqu'à ce qu'il le transmette.")}
        </p>
        <p>
          {t("Des codes peuvent aussi être distribués gratuitement par RankGuess (concours, partenariats) : leurs conditions (durée du VIP, date limite, nombre d'utilisations) sont précisées lors de leur distribution.")}
        </p>
      </Section>
      <Section title={t("6. Droit de rétractation")}>
        <p>
          {t("Le VIP est un contenu numérique fourni immédiatement. Conformément à l'article L221-28 13° du Code de la consommation, avant de payer, tu demandes expressément son exécution immédiate et reconnais perdre ton droit de rétractation une fois le VIP activé ou le code cadeau remis (case à cocher sur le site, confirmation dans l'application). Si le VIP n'a pas pu être activé, contacte-nous : la commande est remboursée.")}
        </p>
        <p>
          {t("Un achat fait dans l'application Android peut aussi faire l'objet d'une demande de remboursement auprès de Google Play, selon les règles de Google. Un achat remboursé (par RankGuess ou par Google) retire du VIP les jours correspondants (sur le compte de l'ami à qui il a été offert, le cas échéant) ; un code cadeau remboursé est désactivé.")}
        </p>
      </Section>
      <Section title={t("7. Garanties et réclamations")}>
        <p>
          {t("Le VIP bénéficie de la garantie légale de conformité des contenus numériques (articles L224-25-12 et suivants du Code de la consommation). Pour toute réclamation : page")} <Link href="/contact">{t("Contact")}</Link> {t("ou")} {orMissing(LEGAL.email)}.
        </p>
      </Section>
      <Section title={t("8. Médiation")}>
        <p>
          {t("En cas de litige non résolu, tu peux recourir gratuitement au médiateur de la consommation :")}{" "}
          {LEGAL.mediatorName ? (LEGAL.mediatorUrl ? <a href={LEGAL.mediatorUrl}>{LEGAL.mediatorName}</a> : LEGAL.mediatorName) : t("Non renseigné")}{t(". Plateforme européenne de règlement en ligne des litiges :")} <a href="https://ec.europa.eu/consumers/odr">{t("ec.europa.eu/consumers/odr")}</a>.
        </p>
      </Section>
      <Section title={t("9. Droit applicable")}>
        <p>{t("Droit français. Ces conditions s'appliquent à toute commande passée depuis leur date de mise à jour.")}</p>
      </Section>
    </LegalPage>
  );
}
