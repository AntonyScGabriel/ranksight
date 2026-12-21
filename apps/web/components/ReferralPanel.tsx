"use client";

import { useEffect, useState } from "react";
import type { ReferralSummaryDto } from "@ranksight/shared";
import { api } from "@/lib/api";
import { t, BASE_PATH } from "@/lib/i18n";

/** Profil : lien de parrainage à partager, filleuls et récompenses */
export function ReferralPanel() {
  const [s, setS] = useState<ReferralSummaryDto | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api.referral().then(setS, () => undefined);
  }, []);
  if (!s) return null;

  const link = `${window.location.origin}${BASE_PATH}/r/${encodeURIComponent(s.code)}`;
  const share = async () => {
    const text = t("Viens deviner le rang des joueurs avec moi sur RankGuess (LoL, Valorant, Rocket League, CS2) :");
    if (navigator.share) {
      await navigator.share({ text, url: link }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(link).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="glass space-y-3 p-6">
      <div>
        <h2 className="font-display text-lg font-semibold">{t("Parrainage")}</h2>
        <p className="text-xs text-muted">
          {s.enabled
            ? t("Partage ton lien. Dès qu'un ami inscrit avec ce lien a confirmé son adresse email et donné {0} réponses, ", s.requiredAnswers) +
              `${s.friendVipDays > 0 ? t("il reçoit {0} jours de VIP", s.friendVipDays) : t("il est compté")}` +
              `${s.vipDays > 0 ? t(" et toi {0} jours (jusqu'à {1} amis par période de 30 jours)", s.vipDays, s.monthlyLimit) : ""}.`
            : t("Partage ton lien pour inviter tes amis à jouer avec toi.")}
        </p>
      </div>
      <div className="flex gap-2">
        <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label={t("Ton lien de parrainage")} className="input min-w-0 flex-1 !py-2 text-xs" />
        <button onClick={share} className="btn-primary shrink-0 !px-4 !py-2 text-xs">{copied ? t("Copié !") : t("Partager")}</button>
      </div>
      <ul className="grid grid-cols-3 gap-2 text-center text-xs">
        <li className="rounded-lg bg-surface-2 p-2"><p className="font-display text-xl font-bold">{s.invited}</p><p className="text-muted">{t("inscrits")}</p></li>
        <li className="rounded-lg bg-surface-2 p-2"><p className="font-display text-xl font-bold">{s.rewarded}</p><p className="text-muted">{t("validés")}</p></li>
        <li className="rounded-lg bg-surface-2 p-2"><p className="font-display text-xl font-bold">{s.pending}</p><p className="text-muted">{t("en cours")}</p></li>
      </ul>
      {s.referredBy && <p className="text-xs text-muted">{t("Ton parrain :")} {s.referredBy}</p>}
    </div>
  );
}
