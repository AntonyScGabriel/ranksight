"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import type { ReferralInviterDto } from "@ranksight/shared";
import { api } from "@/lib/api";
import { rememberReferral } from "@/lib/referral";
import { useSession } from "@/lib/session";
import { Panel, Skeleton } from "@/components/States";
import { Avatar } from "@/components/Header";
import { t } from "@/lib/i18n";

/** Lien de parrainage : invitation d'un joueur. Le code est gardé jusqu'à l'inscription du visiteur. */
export default function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const { me } = useSession();
  const [inviter, setInviter] = useState<ReferralInviterDto | null | undefined>(undefined);

  useEffect(() => {
    api.referralInviter(code).then(
      (i) => {
        rememberReferral(code);
        setInviter(i);
      },
      () => setInviter(null),
    );
  }, [code]);

  if (inviter === undefined) return <Skeleton className="h-72" />;
  if (inviter === null) {
    return (
      <Panel title={t("Lien d'invitation invalide")} text={t("Ce lien ne correspond à aucun joueur. Tu peux quand même jouer à RankGuess !")}>
        <Link href="/" className="btn-primary">{t("Découvrir RankGuess")}</Link>
      </Panel>
    );
  }

  return (
    <div className="glass animate-rise mx-auto max-w-md space-y-5 p-8 text-center">
      <div className="flex justify-center"><Avatar name={inviter.displayName} url={inviter.avatarUrl} size={80} /></div>
      <h1 className="font-display text-2xl font-bold">{inviter.displayName} {t("t'invite sur RankGuess")}</h1>
      <p className="text-muted">
        {t("Regarde un clip de League of Legends, Valorant, Rocket League ou Counter-Strike 2 et devine le rang du joueur. 3 défis par jeu chaque jour, des duels et des classements, gratuitement.")}
        {inviter.friendVipDays > 0 &&
          t(" En t'inscrivant avec ce lien, tu reçois {0} jours de VIP offerts après tes {1} premières réponses.", inviter.friendVipDays, inviter.requiredAnswers)}
      </p>
      {me ? (
        <Link href="/play/daily" className="btn-primary">{t("Jouer les défis du jour")}</Link>
      ) : (
        <div className="flex flex-col gap-2">
          <Link href="/signup" className="btn-primary">{t("Créer mon compte gratuit")}</Link>
          <Link href="/essai" className="btn-ghost justify-center">{t("Essayer d'abord sans compte")}</Link>
        </div>
      )}
    </div>
  );
}
