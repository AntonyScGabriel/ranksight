import Link from "next/link";
import { NO_CLIP_MESSAGES } from "@ranksight/shared";
import { t } from "@/lib/i18n";

export function Panel({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="glass animate-rise mx-auto max-w-md space-y-4 p-8 text-center">
      <h1 className="font-display text-2xl font-bold">{title}</h1>
      {text && <p className="text-muted">{text}</p>}
      {children}
    </div>
  );
}

/** `trial` : page d'essai sans compte proposée en plus de la connexion (pages de jeu) */
export function LoginRequired({ next, text = t("Connecte-toi pour jouer et garder ta progression."), trial }: { next: string; text?: string; trial?: string }) {
  return (
    <Panel title={t("Connexion requise")} text={text}>
      <div className="flex flex-col gap-2">
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="btn-primary">{t("Se connecter")}</Link>
        {trial && (
          <>
            <Link href="/signup" className="btn-ghost justify-center">{t("Créer un compte gratuit")}</Link>
            <Link href={trial} className="text-sm text-muted underline hover:text-ink">{t("ou essayer sans compte (défis d'hier)")}</Link>
          </>
        )}
      </div>
    </Panel>
  );
}

export function NoClip({ action }: { action?: React.ReactNode }) {
  return <Panel title={t(NO_CLIP_MESSAGES.title)} text={t(NO_CLIP_MESSAGES.subtitle)}>{action}</Panel>;
}

export function ErrorPanel({ retry }: { retry?: () => void }) {
  return (
    <Panel title={t("Oups")} text={t("Impossible de charger cette page pour le moment.")}>
      {retry && <button onClick={retry} className="btn-ghost mx-auto">{t("Réessayer")}</button>}
    </Panel>
  );
}

export function Skeleton({ className = "h-48" }: { className?: string }) {
  return <div className={`glass animate-pulse ${className}`} />;
}
