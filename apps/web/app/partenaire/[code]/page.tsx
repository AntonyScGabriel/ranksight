"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { PartnerAcceptResult, PartnerInvitationDto } from "@ranksight/shared";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { ErrorPanel, Panel, Skeleton } from "@/components/States";
import { errorMessage } from "@/components/AuthForm";

const ERRORS: Record<string, string> = {
  compte: "Connecte-toi avec le compte Twitch de la chaîne contactée.",
  refus: "Connexion Twitch annulée : rien n'a été fait.",
  twitch: "Twitch n'a pas répondu, réessaie dans un instant.",
};

/**
 * Lien reçu par message privé Twitch par un streamer dont plusieurs clips ont été repérés : il se connecte avec Twitch
 * (pour prouver que la chaîne est la sienne et autoriser le téléchargement des seuls clips choisis), choisit ses clips et
 * donne son accord, ou refuse. Sans réponse, rien n'est utilisé.
 */
export default function PartnerPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const search = useSearchParams();
  const session = search.get("session");
  const error = search.get("erreur");
  const [data, setData] = useState<PartnerInvitationDto | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<PartnerAcceptResult | null>(null);
  const [declined, setDeclined] = useState(false);

  useEffect(() => {
    api.partnerInvitation(code).then(setData, () => setFailed(true));
  }, [code]);

  if (failed) return <ErrorPanel retry={() => { setFailed(false); api.partnerInvitation(code).then(setData, () => setFailed(true)); }} />;
  if (!data) return <Skeleton className="h-96" />;

  const chosen = selected ?? new Set(data.clips.map((c) => c.id));
  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const accept = async () => {
    if (!session || !chosen.size || !terms) return;
    setBusy(true);
    setMessage(null);
    try {
      setResult(await api.partnerAccept(code, { session, clipIds: [...chosen], acceptTerms: true }));
    } catch (e) {
      setMessage(errorMessage(e, t("L'accord n'a pas pu être enregistré, réessaie.")));
    } finally {
      setBusy(false);
    }
  };

  const decline = async () => {
    setBusy(true);
    try {
      await api.partnerDecline(code);
      setDeclined(true);
    } catch (e) {
      setMessage(errorMessage(e, t("Le refus n'a pas pu être enregistré, réessaie.")));
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <Panel title={t("Merci {0} !", data.streamer.name)} text={t("{0} clip(s) ajouté(s). L'équipe vérifie chaque clip avant de le proposer aux joueurs ; le nom de ta chaîne est affiché après chaque réponse.", result.imported)}>
        {result.failed > 0 && <p className="text-sm text-muted">{t("{0} clip(s) n'ont pas pu être récupérés chez Twitch.", result.failed)}</p>}
        <Link href="/" className="btn-primary">{t("Découvrir RankGuess")}</Link>
      </Panel>
    );
  }
  if (declined || data.status === "DECLINED") {
    return (
      <Panel title={t("C'est noté")} text={t("Aucun de tes clips n'est utilisé et tu ne seras plus contacté. Merci d'avoir répondu !")}>
        <Link href="/" className="btn-ghost">{t("Découvrir RankGuess")}</Link>
      </Panel>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-2">
        <p className="hud-label">{t("Streamers partenaires")}</p>
        <h1 className="font-display text-3xl font-bold">{t("Salut {0} !", data.streamer.name)}</h1>
        <p className="text-muted">
          {t("RankGuess est un jeu gratuit où l'on regarde un clip et où l'on devine le rang du joueur. Certains de tes clips Twitch seraient parfaits pour le jeu : tu choisis lesquels, et ton nom de chaîne est affiché aux joueurs après chaque réponse.")}
        </p>
        {data.status === "ACCEPTED" && <p className="text-sm text-success">{t("Tu as déjà donné ton accord pour {0} clip(s) : merci ! Tu peux en ajouter d'autres ci-dessous.", data.importedClips)}</p>}
      </header>

      {error && ERRORS[error] && <p className="rounded-lg border border-danger/40 p-3 text-sm text-danger">{t(ERRORS[error])}</p>}

      {!data.clips.length ? (
        <Panel title={t("Plus de clip à ajouter")} text={t("Tous tes clips repérés ont déjà été traités.")} />
      ) : (
        <>
          <ul className="space-y-2">
            {data.clips.map((c) => (
              <li key={c.id} className="glass flex items-center gap-3 p-3">
                {session && <input type="checkbox" checked={chosen.has(c.id)} onChange={() => toggle(c.id)} aria-label={t("Choisir ce clip")} className="h-5 w-5 shrink-0" />}
                {c.thumbnailUrl && <img src={c.thumbnailUrl} alt="" className="h-14 w-24 shrink-0 rounded-md object-cover" loading="lazy" />}
                <div className="min-w-0">
                  <a href={c.url} target="_blank" rel="noreferrer" className="block truncate font-medium underline">{c.title}</a>
                  <p className="text-xs text-muted">
                    {c.game.name}{c.durationSec ? ` · ${Math.round(c.durationSec)} s` : ""}{c.rankHint ? ` · ${t("rang annoncé : {0}", c.rankHint)}` : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>

          {!session ? (
            <div className="glass space-y-3 p-5">
              <p className="text-sm text-muted">
                {t("Connecte-toi avec Twitch pour confirmer que la chaîne est la tienne. Twitch nous autorise seulement à récupérer les clips que tu choisis, et l'autorisation est retirée juste après.")}
              </p>
              <div className="flex flex-wrap gap-2">
                <a href={api.partnerTwitchUrl(code)} className="btn-primary">{t("Continuer avec Twitch")}</a>
                <button onClick={decline} disabled={busy} className="btn-ghost">{t("Non merci")}</button>
              </div>
            </div>
          ) : (
            <div className="glass space-y-4 p-5">
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-1 h-4 w-4 shrink-0" />
                <span>
                  {t("J'autorise RankGuess à utiliser gratuitement, sans exclusivité, les clips choisis dans le jeu : hébergés par RankGuess, montrés aux joueurs, avec le nom de ma chaîne affiché après chaque réponse. Je peux les faire retirer à tout moment depuis la page Contact. Aucune utilisation sur les réseaux sociaux sans un nouvel accord de ma part.")}
                </span>
              </label>
              {message && <p className="text-sm text-danger">{message}</p>}
              <div className="flex flex-wrap gap-2">
                <button onClick={accept} disabled={busy || !terms || !chosen.size} className="btn-primary">
                  {busy ? t("Récupération des clips…") : t("Valider ({0} clip(s))", chosen.size)}
                </button>
                <button onClick={decline} disabled={busy} className="btn-ghost">{t("Non merci")}</button>
              </div>
            </div>
          )}
        </>
      )}
      <p className="text-xs text-muted">
        {t("Données conservées : identifiant et nom de ta chaîne Twitch, clips choisis et date de ton accord, pour prouver ton accord et te créditer. Détails dans la")}{" "}
        <Link href="/legal/confidentialite" className="underline">{t("politique de confidentialité")}</Link>.
      </p>
    </div>
  );
}
