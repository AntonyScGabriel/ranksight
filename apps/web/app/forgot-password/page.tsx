"use client";

import Link from "next/link";
import { useState } from "react";
import { ForgotPasswordInput, firstIssue } from "@ranksight/shared";
import { api } from "@/lib/api";
import { AuthCard, Field, FormError, errorMessage } from "@/components/AuthForm";
import { t } from "@/lib/i18n";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = ForgotPasswordInput.safeParse({ email });
    if (!parsed.success) return setError(firstIssue(parsed.error));
    setPending(true);
    setError(null);
    try {
      await api.forgotPassword(parsed.data.email);
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  if (sent) {
    return (
      <AuthCard title={t("Vérifie tes emails")}>
        <p className="text-center text-muted">
          {t("Si un compte existe avec l'adresse")} <strong className="text-ink">{email.trim().toLowerCase()}</strong>{t(", tu vas recevoir un lien pour choisir un nouveau mot de passe. Il est valable 1 heure.")}
        </p>
        <Link href="/login" className="btn-ghost mx-auto flex w-fit">{t("Retour à la connexion")}</Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t("Mot de passe oublié")} subtitle={t("Indique l'email de ton compte : on t'envoie un lien pour en choisir un nouveau.")}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t("Email")} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <FormError message={error} />
        <button disabled={pending} className="btn-primary w-full">{pending ? t("Envoi…") : t("Recevoir le lien")}</button>
      </form>
      <p className="text-center text-sm"><Link href="/login" className="text-violet-soft hover:underline">{t("Retour à la connexion")}</Link></p>
    </AuthCard>
  );
}
