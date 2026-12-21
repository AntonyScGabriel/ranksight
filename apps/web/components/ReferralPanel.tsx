"use client";

import { useEffect, useState } from "react";
import type { ReferralSummaryDto } from "@ranksight/shared";
import { api } from "@/lib/api";

/** Profil : lien de parrainage à partager, filleuls et récompenses */
export function ReferralPanel() {
  const [s, setS] = useState<ReferralSummaryDto | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api.referral().then(setS, () => undefined);
  }, []);
  if (!s) return null;

  const link = `${window.location.origin}/r/${encodeURIComponent(s.code)}`;
  const share = async () => {
    const text = "Viens deviner le rang des joueurs avec moi sur RankGuess (LoL, Valorant, Rocket League, CS2) :";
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
        <h2 className="font-display text-lg font-semibold">Parrainage</h2>
        <p className="text-xs text-muted">
          {s.enabled
            ? `Partage ton lien. Dès qu'un ami inscrit avec ce lien a confirmé son adresse email et donné ${s.requiredAnswers} réponses, ` +
              `${s.friendVipDays > 0 ? `il reçoit ${s.friendVipDays} jours de VIP` : "il est compté"}` +
              `${s.vipDays > 0 ? ` et toi ${s.vipDays} jours (jusqu'à ${s.monthlyLimit} amis par période de 30 jours)` : ""}.`
            : "Partage ton lien pour inviter tes amis à jouer avec toi."}
        </p>
      </div>
      <div className="flex gap-2">
        <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Ton lien de parrainage" className="input min-w-0 flex-1 !py-2 text-xs" />
        <button onClick={share} className="btn-primary shrink-0 !px-4 !py-2 text-xs">{copied ? "Copié !" : "Partager"}</button>
      </div>
      <ul className="grid grid-cols-3 gap-2 text-center text-xs">
        <li className="rounded-lg bg-surface-2 p-2"><p className="font-display text-xl font-bold">{s.invited}</p><p className="text-muted">inscrits</p></li>
        <li className="rounded-lg bg-surface-2 p-2"><p className="font-display text-xl font-bold">{s.rewarded}</p><p className="text-muted">validés</p></li>
        <li className="rounded-lg bg-surface-2 p-2"><p className="font-display text-xl font-bold">{s.pending}</p><p className="text-muted">en cours</p></li>
      </ul>
      {s.referredBy && <p className="text-xs text-muted">Ton parrain : {s.referredBy}</p>}
    </div>
  );
}
