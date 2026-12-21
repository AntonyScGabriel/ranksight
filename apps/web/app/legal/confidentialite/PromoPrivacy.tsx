import { PROMO_REMOVAL_DAYS } from "@ranksight/shared";
import { t } from "@/lib/i18n";

/** Vidéos promotionnelles : lignes ajoutées au tableau des données (texte validé, publié avec l'option) */
export function PromoPrivacyRows() {
  return (
    <>
      <tr>
        <td>{t("Accord ou retrait pour la promotion d'un clip (identifiant du clip et de ton compte, date, version des conditions, motif d'un retrait ; pour un accord donné par écrit : date de l'accord, description et copie de la preuve, administrateur qui l'a enregistré)")}</td>
        <td>{t("Prouver ton accord et respecter son retrait")}</td>
        <td>{t("Consentement pour l'utilisation du clip ; intérêt légitime pour la conservation de la preuve")}</td>
      </tr>
      <tr>
        <td>{t("Utilisations promotionnelles d'un clip (référence de la vidéo produite, date, version de l'accord, rang au moment de l'utilisation)")}</td>
        <td>{t("Savoir quelles vidéos utilisent un clip")}</td>
        <td>{t("Intérêt légitime")}</td>
      </tr>
      <tr>
        <td>{t("Publications des vidéos promotionnelles (réseau, lien, date) et demandes de suppression avec leur traitement")}</td>
        <td>{t("Retirer les vidéos après un retrait")}</td>
        <td>{t("Intérêt légitime, respect de ton retrait")}</td>
      </tr>
      <tr>
        <td>{t("Journaux techniques de l'outil de production des vidéos (appels, clips transmis)")}</td>
        <td>{t("Sécurité, contrôle des accès")}</td>
        <td>{t("Intérêt légitime")}</td>
      </tr>
    </>
  );
}

/** Vidéos promotionnelles : durées de conservation (texte validé, publié avec l'option) */
export function PromoRetentionItems() {
  return (
    <>
      <li>
        {t("Vidéos promotionnelles : l'outil de production reçoit seulement le clip, le jeu, le rang validé, la durée, la version et la date de l'accord et l'indication « son coupé », jamais ton identité, tes pseudos, ton email, ta région, la preuve de rang ni tes notes.")}
      </li>
      <li>{t("Fichier du clip chez l'outil de production : supprimé juste après le montage, et en tout cas dans les 24 heures.")}</li>
      <li>{t("Vidéos produites non publiées : supprimées dès la fin de l'accord ou l'abandon de la vidéo.")}</li>
      <li>{t("Copie locale d'une vidéo publiée chez l'outil de production : supprimée après 30 jours, ou dès la fin de l'accord.")}</li>
      <li>{t("Vidéos sur les comptes officiels : supprimées sous")} {PROMO_REMOVAL_DAYS} {t("jours au plus après la fin de l'accord.")}</li>
      <li>
        {t("Preuves d'accord, de retrait, d'utilisation, de publication et de suppression : 5 ans après la fin de l'accord ou la suppression du clip, sans aucun fichier vidéo.")}
      </li>
      <li>{t("Journaux techniques de l'outil de production : 12 mois.")}</li>
    </>
  );
}
