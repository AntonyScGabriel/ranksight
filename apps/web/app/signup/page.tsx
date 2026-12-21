"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MIN_AGE, SignupInput, PSEUDO_RULE } from "@ranksight/shared";
import { api, ApiError } from "@/lib/api";
import { safeNext } from "@/lib/nav";
import { useSession } from "@/lib/session";
import { AuthCard, Divider, Field, FormError, OAuthButtons, errorMessage } from "@/components/AuthForm";
import { t } from "@/lib/i18n";

type Fields = "pseudo" | "email" | "password" | "passwordConfirm" | "acceptTerms";

export default function SignupPage() {
  return (
    <Suspense>
      <Signup />
    </Suspense>
  );
}

function Signup() {
  const router = useRouter();
  const params = useSearchParams();
  const { me, refresh } = useSession();
  const next = safeNext(params.get("next"));
  const [form, setForm] = useState({ pseudo: "", email: "", password: "", passwordConfirm: "" });
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Fields, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (me) router.replace(next);
  }, [me, next, router]);

  const set = (key: Exclude<Fields, "acceptTerms">) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setFieldErrors((f) => ({ ...f, [key]: undefined }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = SignupInput.safeParse({ ...form, acceptTerms });
    if (!parsed.success) {
      const errors: Partial<Record<Fields, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as Fields;
        errors[key] ??= issue.message;
      }
      return setFieldErrors(errors);
    }
    setPending(true);
    try {
      await api.signup({ ...form, acceptTerms });
      await refresh();
    } catch (err) {
      if (err instanceof ApiError && err.code === "PSEUDO_TAKEN") setFieldErrors({ pseudo: err.message });
      else if (err instanceof ApiError && err.code === "EMAIL_TAKEN") setFieldErrors({ email: err.message });
      else setError(errorMessage(err, t("Inscription impossible, réessaie dans un instant.")));
      setPending(false);
    }
  };

  return (
    <AuthCard title={t("Créer un compte")} subtitle={t("Gratuit. Ton pseudo apparaît dans les classements et le chat.")}>
      <OAuthButtons next={next} onError={setError} />
      <Divider />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t("Pseudo")} autoComplete="username" value={form.pseudo} onChange={set("pseudo")} error={fieldErrors.pseudo} hint={PSEUDO_RULE} maxLength={20} />
        <Field label={t("Email")} type="email" autoComplete="email" value={form.email} onChange={set("email")} error={fieldErrors.email} />
        <Field label={t("Mot de passe")} type="password" autoComplete="new-password" value={form.password} onChange={set("password")} error={fieldErrors.password} hint={t("8 caractères minimum, avec au moins une lettre et un chiffre")} />
        <Field label={t("Confirmation du mot de passe")} type="password" autoComplete="new-password" value={form.passwordConfirm} onChange={set("passwordConfirm")} error={fieldErrors.passwordConfirm} />
        <div className="space-y-1">
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => {
                setAcceptTerms(e.target.checked);
                setFieldErrors((f) => ({ ...f, acceptTerms: undefined }));
              }}
              className="mt-0.5 h-4 w-4 accent-violet"
              aria-describedby="terms-error"
            />
            <span>
              {t("J'ai")} {MIN_AGE} {t("ans ou plus et j'accepte les")}{" "}
              <Link href="/legal/cgu" target="_blank" className="text-violet-soft underline">{t("conditions d'utilisation")}</Link> {t("et la")}{" "}
              <Link href="/legal/confidentialite" target="_blank" className="text-violet-soft underline">{t("politique de confidentialité")}</Link>.
            </span>
          </label>
          {fieldErrors.acceptTerms && <p id="terms-error" className="text-xs text-danger">{fieldErrors.acceptTerms}</p>}
        </div>
        <FormError message={error} />
        <button disabled={pending} className="btn-primary w-full">{pending ? t("Création…") : t("Créer mon compte")}</button>
      </form>
      <p className="text-center text-sm text-muted">
        {t("Déjà un compte ?")}{" "}
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-violet-soft hover:underline">{t("Se connecter")}</Link>
      </p>
    </AuthCard>
  );
}
