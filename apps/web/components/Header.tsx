"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { CosmeticRefDto } from "@ranksight/shared";
import { media } from "@/lib/api";
import { useChat } from "@/lib/chat";
import { useSession } from "@/lib/session";
import { FlairBadge, frameBackground } from "./Flair";
import { VipBadge } from "./VipBadge";
import { t } from "@/lib/i18n";

const NAV = [
  { href: "/play/daily", label: t("Défis du jour"), short: t("Défis") },
  { href: "/play/infinite", label: t("Infini"), short: t("Infini") },
  { href: "/versus", label: t("Duels"), short: t("Duels") },
  /** Salons (publics, privés, salons gratuits par défaut) : section à part, séparée des duels 1 contre 1 */
  { href: "/rooms", label: t("Salons"), short: t("Salons") },
  /** Tournois (joueurs VIP, publics ou privés) et événements de l'équipe : onglet à part, facile à trouver */
  { href: "/tournaments", label: t("Tournois"), short: t("Tournois") },
  { href: "/leaderboard", label: t("Classements"), short: t("Top") },
  { href: "/chat", label: t("Chat"), short: t("Chat") },
  { href: "/friends", label: t("Amis"), short: t("Amis") },
];
/** Téléphone : entrées de la barre du bas ; les autres sont dans le menu « Plus » */
const PHONE = NAV.filter((n) => ["/play/daily", "/versus", "/rooms", "/tournaments"].includes(n.href));
const MORE = NAV.filter((n) => !PHONE.includes(n));
/** Onglet affiché dans la barre du haut sur grand écran (et toujours dans le menu du compte) */
const NAV_WIDE = { href: "/suggestions", label: t("Suggestions") };

export function Header() {
  const pathname = usePathname();
  const { me, loading, logout } = useSession();
  const { unread, versusPending, roomInvites } = useChat();
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const isActive = (href: string) => pathname.startsWith(href);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line/60 bg-void/70 backdrop-blur-xl">
        <nav className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4">
          <Link href="/" className="font-display text-lg font-bold tracking-wide">
            {t("RANK")}<span className="text-neon">{t("GUESS")}</span>
          </Link>
          <ul className="hidden gap-1 md:flex">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  className={`relative whitespace-nowrap rounded-lg px-3 py-2 text-sm transition hover:bg-surface hover:text-ink ${isActive(n.href) ? "text-ink" : "text-muted"}`}
                >
                  {/* Libellés courts sur tablette (9 entrées), complets sur grand écran */}
                  <span className="lg:hidden">{n.short}</span>
                  <span className="hidden lg:inline">{n.label}</span>
                  {n.href === "/friends" && unread > 0 && <Badge n={unread} />}
                  {n.href === "/versus" && versusPending > 0 && <Badge n={versusPending} />}
                  {n.href === "/rooms" && roomInvites > 0 && <Badge n={roomInvites} />}
                </Link>
              </li>
            ))}
            <li className="hidden xl:block">
              <Link
                href={NAV_WIDE.href}
                className={`rounded-lg px-3 py-2 text-sm transition hover:bg-surface hover:text-ink ${isActive(NAV_WIDE.href) ? "text-ink" : "text-muted"}`}
              >
                {NAV_WIDE.label}
              </Link>
            </li>
          </ul>

          <div className="ml-auto flex items-center gap-3">
            {!loading && !me && (
              <>
                <Link href="/signup" className="hidden text-sm text-muted hover:text-ink sm:inline">{t("Créer un compte")}</Link>
                <Link href="/login" className="btn-primary !px-4 !py-2 text-sm">{t("Se connecter")}</Link>
              </>
            )}
            {me && (
              <div ref={menuRef} className="relative">
                <button
                  onClick={() => setOpen((o) => !o)}
                  className="flex items-center gap-2 rounded-full border border-line py-1 pl-1 pr-3 text-sm transition hover:border-violet"
                  aria-haspopup="menu"
                  aria-expanded={open}
                >
                  <span className="relative">
                    <Avatar name={me.displayName} url={me.avatarUrl} frame={me.flair.frame} />
                    {me.newRewards > 0 && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-void bg-neon" aria-label={t("Nouvelle récompense")} />}
                  </span>
                  <span className="hidden sm:inline">{me.displayName}</span>
                  <FlairBadge flair={me.flair} size={12} />
                  {me.vip.active && <VipBadge />}
                </button>
                {open && (
                  <div role="menu" className="glass absolute right-0 mt-2 w-56 overflow-hidden p-1 shadow-2xl">
                    <MenuLink href="/profile" onClick={() => setOpen(false)}>{t("Mon profil")}</MenuLink>
                    <MenuLink href="/rewards" onClick={() => setOpen(false)}>
                      {t("Mes récompenses")}
                      {me.newRewards > 0 && <span className="ml-2 rounded-full bg-neon px-1.5 text-[10px] font-bold text-void">{me.newRewards}</span>}
                    </MenuLink>
                    <MenuLink href="/achievements" onClick={() => setOpen(false)}>{t("Mes succès")}</MenuLink>
                    <MenuLink href="/shop" onClick={() => setOpen(false)}>{t("Boutique VIP")}</MenuLink>
                    <MenuLink href="/my-clips" onClick={() => setOpen(false)}>{t("Mes clips")}</MenuLink>
                    <MenuLink href="/submit" onClick={() => setOpen(false)}>{t("Proposer un clip")}</MenuLink>
                    <MenuLink href="/suggestions" onClick={() => setOpen(false)}>{t("Suggestions")}</MenuLink>
                    {me.role !== "USER" && (
                      <a
                        href={`${process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:3001"}${me.role === "REVIEWER" ? "/triage" : ""}`}
                        className="block rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-2 hover:text-ink"
                      >
                        {me.role === "REVIEWER" ? t("Tri des clips") : t("Administration")}
                      </a>
                    )}
                    <button onClick={logout} className="block w-full rounded-lg px-3 py-2 text-left text-sm text-danger hover:bg-surface-2">
                      {t("Se déconnecter")}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </nav>
      </header>

      {/* Téléphone : 4 entrées principales et « Plus » pour le reste (comme l'application) */}
      {moreOpen && (
        <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setMoreOpen(false)} aria-hidden />
      )}
      {moreOpen && (
        <div id="more-menu" role="menu" className="glass fixed inset-x-3 bottom-[4.5rem] z-40 space-y-1 p-2 md:hidden">
          {[...MORE, NAV_WIDE, { href: "/profile", label: t("Profil") }].map((n) => (
            <Link
              key={n.href}
              href={n.href}
              role="menuitem"
              onClick={() => setMoreOpen(false)}
              className={`relative flex items-center justify-between rounded-lg px-4 py-3 text-sm ${isActive(n.href) ? "bg-surface-2 text-neon" : "text-ink hover:bg-surface-2"}`}
            >
              {n.label}
              {n.href === "/friends" && unread > 0 && <span className="rounded-full bg-danger px-1.5 text-[11px] font-bold text-white">{unread}</span>}
              {n.href === "/profile" && (me?.newRewards ?? 0) > 0 && <span className="rounded-full bg-neon px-1.5 text-[11px] font-bold text-void">{me?.newRewards}</span>}
            </Link>
          ))}
        </div>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line/60 bg-void/85 backdrop-blur-xl md:hidden">
        <ul className="grid grid-cols-5">
          {PHONE.map((n) => (
            <li key={n.href}>
              <Link
                href={n.href}
                className={`relative flex h-16 items-center justify-center text-[11px] font-medium ${isActive(n.href) ? "text-neon" : "text-muted"}`}
              >
                {n.short}
                {n.href === "/versus" && versusPending > 0 && <Badge n={versusPending} />}
                {n.href === "/rooms" && roomInvites > 0 && <Badge n={roomInvites} />}
              </Link>
            </li>
          ))}
          <li>
            <button
              onClick={() => setMoreOpen((o) => !o)}
              aria-expanded={moreOpen}
              aria-controls="more-menu"
              className={`relative flex h-16 w-full items-center justify-center text-[11px] font-medium ${moreOpen || MORE.some((n) => isActive(n.href)) || isActive("/profile") ? "text-neon" : "text-muted"}`}
            >
              {t("☰ Plus")}
              {unread + (me?.newRewards ?? 0) > 0 && <Badge n={unread + (me?.newRewards ?? 0)} />}
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}

function MenuLink({ href, children, onClick }: { href: string; children: React.ReactNode; onClick: () => void }) {
  return (
    <Link href={href} onClick={onClick} className="block rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-2 hover:text-ink">
      {children}
    </Link>
  );
}

function Badge({ n }: { n: number }) {
  return (
    <span className="absolute -right-1 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
      {n > 9 ? "9+" : n}
    </span>
  );
}

/** Avatar du joueur (photo ou initiale), entouré de son cadre équipé s'il en a un */
export function Avatar({ name, url, size = 28, frame }: { name: string; url: string | null; size?: number; frame?: CosmeticRefDto | null }) {
  // Photo introuvable (supprimée, lien externe expiré) : on revient à l'initiale
  const [failed, setFailed] = useState<string | null>(null);
  const inner = url && failed !== url ? (
    <img src={media(url)} alt="" width={size} height={size} onError={() => setFailed(url)} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span
      className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet to-neon-blue font-display font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
  if (!frame) return inner;
  const ring = Math.max(2, Math.round(size / 14));
  return (
    <span
      title={t("Cadre {0}", frame.name)}
      className="inline-grid shrink-0 place-items-center rounded-full"
      style={{ padding: ring, background: frameBackground(frame), boxShadow: `0 0 ${Math.round(size / 4)}px ${frame.color}55` }}
    >
      {inner}
    </span>
  );
}
