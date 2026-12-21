"use client";

import { useEffect } from "react";
import { api, ApiError } from "./api";

/**
 * Lien de parrainage (/r/<code>) : le code est gardé dans le navigateur, puis envoyé à l'API dès que le visiteur est
 * connecté (inscription par email, Google ou Discord). Gardé 30 jours au plus ; l'API n'accepte le lien que dans les jours
 * qui suivent la création du compte.
 */
const KEY = "rg:ref";
const MAX_AGE_MS = 30 * 86_400_000;

export function rememberReferral(code: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {
    // Stockage indisponible (navigation privée stricte) : pas de parrainage
  }
}

function pending(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { code?: unknown; at?: unknown };
    if (typeof v.code === "string" && typeof v.at === "number" && Date.now() - v.at < MAX_AGE_MS) return v.code;
  } catch {
    // Valeur illisible : effacée ci-dessous
  }
  localStorage.removeItem(KEY);
  return null;
}

/** Envoie le code de parrainage en attente une fois le joueur connecté (une seule fois, effacé ensuite) */
export function useReferralClaim(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return;
    const code = pending();
    if (!code) return;
    api.setReferrer(code).then(
      () => localStorage.removeItem(KEY),
      // Refus définitif (déjà parrainé, compte trop ancien, soi-même…) : oublié ; panne : réessayé plus tard
      (e) => { if (e instanceof ApiError && e.status < 500) localStorage.removeItem(KEY); },
    );
  }, [userId]);
}
