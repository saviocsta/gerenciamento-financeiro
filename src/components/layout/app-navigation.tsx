"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Banknote,
  BarChart3,
  FolderKanban,
  Home,
  ListChecks,
  LogOut,
  Menu,
  Plus,
  Sparkles,
  Tag,
  TrendingUp,
  UserCircle2,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { signOutLocalAction } from "@/app/actions/auth";
import { Logo } from "@/components/brand/logo";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import { MotionPopover } from "@/components/motion/primitives";
import { PlanSwitcher } from "@/components/plans/plan-switcher";
import { PrivacyToggleButton } from "@/components/privacy/privacy-provider";
import { isAnyModalOpen } from "@/lib/hooks/use-body-scroll-lock";
import {
  DURATION,
  EASE_ENTER,
  EASE_EXIT,
  getStaggerDelay,
  SPRING_PILL,
  SPRING_SOFT,
  TAP_SCALE,
} from "@/lib/motion";
import { clearAllClientCache } from "@/lib/security/client-cache";
import type { PlanRow } from "@/lib/supabase/types";

export const APP_NAV_ITEMS = [
  {
    href: "/inicio",
    label: "Início",
    shortLabel: "Início",
    group: "main",
    iconColor: "text-teal-500",
    iconBg: "bg-teal-500/12",
    description: "Resumo do saldo e quanto sobra por dia até o próximo salário",
    icon: Home,
  },
  {
    href: "/pagamentos",
    label: "Salário e Renda",
    shortLabel: "Salário",
    group: "main",
    iconColor: "text-emerald-500",
    iconBg: "bg-emerald-500/12",
    description:
      "Cadastre o salário que você ganha por mês, dia útil, 13º, férias e renda extra",
    icon: Banknote,
  },
  {
    href: "/lancamentos",
    label: "Gastos e Entradas",
    shortLabel: "Gastos",
    group: "main",
    iconColor: "text-sky-500",
    iconBg: "bg-sky-500/12",
    description: "Registre despesas, contas fixas, compras e entradas extras",
    icon: ListChecks,
  },
  {
    href: "/planejar",
    label: "Previsão e Metas",
    shortLabel: "Previsão",
    group: "main",
    iconColor: "text-indigo-500",
    iconBg: "bg-indigo-500/12",
    description: "Parcelamentos, previsão de saldo futuro, calendário e metas",
    icon: TrendingUp,
  },
  {
    href: "/categorias",
    label: "Categorias e Cartões",
    shortLabel: "Cartões",
    group: "tools",
    iconColor: "text-amber-500",
    iconBg: "bg-amber-500/12",
    description: "Limites mensais por categoria e faturas dos cartões de crédito",
    icon: Tag,
  },
  {
    href: "/relatorios",
    label: "Relatórios e Planilhas",
    shortLabel: "Relat.",
    group: "tools",
    iconColor: "text-cyan-500",
    iconBg: "bg-cyan-500/12",
    description: "Gráficos, importar planilhas/extratos (XLSX, CSV, OFX) e exportar",
    icon: BarChart3,
  },
  {
    href: "/ia",
    label: "Assistente IA",
    shortLabel: "IA",
    group: "tools",
    iconColor: "text-violet-500",
    iconBg: "bg-violet-500/12",
    description: "Dicas de economia em R$, chat do planejamento e categorização",
    icon: Sparkles,
  },
  {
    href: "/planejamentos",
    label: "Planejamentos",
    shortLabel: "Planejamentos",
    group: "tools",
    iconColor: "text-rose-500",
    iconBg: "bg-rose-500/12",
    description: "Criar, duplicar, arquivar e comparar planejamentos",
    icon: FolderKanban,
  },
] as const;

const MOBILE_BOTTOM_HREFS = [
  "/inicio",
  "/pagamentos",
  "/lancamentos",
  "/planejar",
  "/ia",
] as const;

function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/inicio") {
    return pathname === "/inicio";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function getUserInitials(name: string, email: string): string {
  const source = (name || email || "MB").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export interface AppShellNavProps {
  userName: string;
  userEmail: string;
  activePlans: PlanRow[];
  activePlan: PlanRow | null;
}

export function AppShellNavigation({
  userName,
  userEmail,
  activePlans,
  activePlan,
}: AppShellNavProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const prefersReducedMotion = useAppReducedMotion();

  const initials = getUserInitials(userName, userEmail);
  const displayName = userName.trim() || userEmail.split("@")[0] || "Usuário";
  const currentNavItem = APP_NAV_ITEMS.find((item) =>
    isRouteActive(pathname, item.href),
  );
  const currentPageLabel =
    currentNavItem?.label ??
    (isRouteActive(pathname, "/conta") ? "Minha Conta" : "Meu Bolso");

  const mainItems = APP_NAV_ITEMS.filter((i) => i.group === "main");
  const toolItems = APP_NAV_ITEMS.filter((i) => i.group === "tools");
  const accountActive = isRouteActive(pathname, "/conta");

  useEffect(() => {
    if (!drawerOpen) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
    };
  }, [drawerOpen]);

  // Gesto estilo Telegram no celular: arrastar da borda esquerda abre o menu
  useEffect(() => {
    let startX: number | null = null;
    let startY: number | null = null;

    function handleTouchStart(e: TouchEvent) {
      if (window.innerWidth >= 1024 || drawerOpen || isAnyModalOpen()) return;
      const touch = e.touches[0];
      if (touch && touch.clientX <= 26) {
        startX = touch.clientX;
        startY = touch.clientY;
      } else {
        startX = null;
        startY = null;
      }
    }

    function handleTouchEnd(e: TouchEvent) {
      if (startX === null || startY === null) return;
      const touch = e.changedTouches[0];
      if (touch) {
        const dx = touch.clientX - startX;
        const dy = Math.abs(touch.clientY - startY);
        if (dx >= 52 && dy < 60) {
          setDrawerOpen(true);
        }
      }
      startX = null;
      startY = null;
    }

    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchend", handleTouchEnd);
    };
  }, [drawerOpen]);

  return (
    <>
      {/* SIDEBAR FIXA NO DESKTOP */}
      <aside
        aria-label="Barra lateral de navegação"
        className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-xl lg:flex"
      >
        <div className="flex h-16 items-center justify-between border-b border-[var(--border)]/80 px-4">
          <Logo href="/inicio" size="sm" />
          <PrivacyToggleButton compact />
        </div>

        <div className="border-b border-[var(--border)]/70 p-3">
          <p className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            Planejamento ativo
          </p>
          <PlanSwitcher
            activePlans={activePlans}
            activePlan={activePlan}
            fullWidth
          />
        </div>

        <nav
          aria-label="Navegação principal do aplicativo"
          className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
        >
          <div>
            <p className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              Dia a dia
            </p>
            <ul className="space-y-1">
              {mainItems.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      title={item.description}
                      aria-current={active ? "page" : undefined}
                      className={`group relative flex min-h-10 items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                        active
                          ? "font-bold text-[var(--fg)]"
                          : "font-medium text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="desktop-nav-active-pill"
                          transition={
                            prefersReducedMotion ? { duration: 0.01 } : SPRING_PILL
                          }
                          className="absolute inset-0 rounded-xl bg-[var(--accent)]/14"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={`relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 ${
                          active
                            ? "scale-105 bg-[var(--accent)] text-[var(--accent-fg)]"
                            : `${item.iconBg} ${item.iconColor}`
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="relative z-10 truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          <div>
            <p className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              Ferramentas
            </p>
            <ul className="space-y-1">
              {toolItems.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      title={item.description}
                      aria-current={active ? "page" : undefined}
                      className={`group relative flex min-h-10 items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                        active
                          ? "font-bold text-[var(--fg)]"
                          : "font-medium text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="desktop-nav-active-pill"
                          transition={
                            prefersReducedMotion ? { duration: 0.01 } : SPRING_PILL
                          }
                          className="absolute inset-0 rounded-xl bg-[var(--accent)]/14"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={`relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 ${
                          active
                            ? "scale-105 bg-[var(--accent)] text-[var(--accent-fg)]"
                            : `${item.iconBg} ${item.iconColor}`
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="relative z-10 truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </nav>

        <div className="border-t border-[var(--border)]/80 bg-[var(--bg)]/50 p-3">
          <div className="flex items-center gap-2.5 rounded-xl px-1.5 py-1">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--accent)] to-teal-700 text-xs font-extrabold text-white shadow-xs">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-[var(--fg)]">
                {displayName}
              </p>
              <p className="truncate text-[11px] text-[var(--fg-muted)]">
                {userEmail}
              </p>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            <Link
              href="/conta"
              aria-current={accountActive ? "page" : undefined}
              className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                accountActive
                  ? "bg-[var(--accent)]/14 text-[var(--fg)]"
                  : "bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--surface-muted)]"
              }`}
            >
              <UserCircle2 className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              Conta
            </Link>

            <form
              action={signOutLocalAction}
              onSubmit={() => clearAllClientCache()}
            >
              <button
                type="submit"
                aria-label="Sair da conta"
                className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-red-500/10 hover:text-[var(--danger)]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sair
              </button>
            </form>
          </div>
        </div>
      </aside>

      {/* TOPBAR EM PÍLULA FLUTUANTE NO MOBILE (NÃO ALTERA O PC) */}
      <div className="sticky top-0 z-20 px-3 pt-2.5 lg:hidden">
        <motion.header
          initial={prefersReducedMotion ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: DURATION.base, ease: EASE_ENTER }}
          className="flex h-13 items-center justify-between gap-2 rounded-full border border-[var(--border)]/75 bg-[var(--surface)]/78 px-2 shadow-lg shadow-black/10 backdrop-blur-xl ring-1 ring-black/5 dark:border-white/12 dark:bg-[#0f172a]/72 dark:shadow-black/35 dark:ring-white/8"
        >
          <div className="flex min-w-0 items-center gap-2">
            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              transition={SPRING_PILL}
              onClick={() => setDrawerOpen(true)}
              aria-label="Abrir menu lateral"
              aria-expanded={drawerOpen}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)]/80 bg-[var(--bg)]/75 text-[var(--fg)] transition-colors hover:border-[var(--accent)]/60 hover:bg-[var(--surface-muted)]"
            >
              <Menu className="h-4.5 w-4.5" aria-hidden="true" />
            </motion.button>
            <div className="min-w-0 pr-1">
              <AnimatePresence mode="wait" initial={false}>
                <motion.p
                  key={currentPageLabel}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0, transition: { duration: 0.01 } }
                      : {
                          opacity: 0,
                          y: -4,
                          transition: { duration: DURATION.exit, ease: EASE_EXIT },
                        }
                  }
                  transition={{ duration: DURATION.base, ease: EASE_ENTER }}
                  className="truncate text-xs font-bold leading-tight text-[var(--fg)]"
                >
                  {currentPageLabel}
                </motion.p>
              </AnimatePresence>
              <p className="truncate text-[10px] font-semibold text-[var(--accent)]">
                Meu Bolso
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <PrivacyToggleButton compact />
            <PlanSwitcher activePlans={activePlans} activePlan={activePlan} />
          </div>
        </motion.header>
      </div>

      {/* DRAWER MOBILE EM PÍLULA COM BLUR E ANIMAÇÕES SUAVES */}
      <AnimatePresence>
        {drawerOpen && (
          <div data-modal-sheet="true" className="fixed inset-0 z-[70] lg:hidden">
            {/* Backdrop suave com blur */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{
                opacity: 0,
                transition: { duration: prefersReducedMotion ? 0.01 : DURATION.exit, ease: EASE_EXIT },
              }}
              transition={{ duration: prefersReducedMotion ? 0.01 : DURATION.base, ease: EASE_ENTER }}
              onClick={() => setDrawerOpen(false)}
              className="absolute inset-0 bg-black/52 backdrop-blur-[6px]"
            />

            {/* Painel flutuante em formato pílula com vidro fosco + gesto arrastar para fechar */}
            <motion.aside
              aria-label="Menu lateral do aplicativo"
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { x: "-106%", opacity: 0.6, scale: 0.97 }
              }
              animate={{ x: 0, opacity: 1, scale: 1 }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : {
                      x: "-106%",
                      opacity: 0,
                      scale: 0.97,
                      transition: { duration: DURATION.exit, ease: EASE_EXIT },
                    }
              }
              transition={prefersReducedMotion ? { duration: 0.01 } : SPRING_SOFT}
              drag={prefersReducedMotion ? false : "x"}
              dragConstraints={{ left: -260, right: 0 }}
              dragElastic={{ left: 0.08, right: 0.04 }}
              onDragEnd={(_e, info) => {
                if (info.offset.x < -75 || info.velocity.x < -380) {
                  setDrawerOpen(false);
                }
              }}
              className="absolute inset-y-3 left-3 flex w-[84vw] max-w-[312px] flex-col overflow-hidden rounded-[30px] border border-white/20 bg-[var(--surface)]/82 shadow-2xl shadow-black/35 backdrop-blur-2xl ring-1 ring-black/5 dark:border-white/12 dark:bg-[#0f172a]/80 dark:ring-white/10"
            >
              {/* Cabeçalho em pílula estilo Telegram com gradiente e avatar */}
              <div className="relative m-2.5 overflow-hidden rounded-[24px] bg-gradient-to-br from-[#0f766e] via-[#0d9488] to-[#115e59] px-4 pb-4 pt-4 text-white shadow-md">
                <div
                  className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/15 blur-2xl"
                  aria-hidden="true"
                />
                <div className="relative flex items-start justify-between gap-2">
                  <motion.div
                    initial={prefersReducedMotion ? false : { scale: 0.85, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 420, damping: 26, delay: 0.05 }}
                    className="flex h-13 w-13 items-center justify-center rounded-full border-2 border-white/35 bg-white/15 text-base font-extrabold tracking-tight text-white shadow-md backdrop-blur-sm"
                  >
                    {initials}
                  </motion.div>
                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.88 }}
                    onClick={() => setDrawerOpen(false)}
                    aria-label="Fechar menu lateral"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </motion.button>
                </div>

                <div className="relative mt-2.5">
                  <p className="truncate text-sm font-bold leading-snug text-white">
                    {displayName}
                  </p>
                  <p className="truncate text-[11px] text-white/80">
                    {userEmail}
                  </p>
                  {activePlan && (
                    <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-black/20 px-2.5 py-0.5 text-[11px] font-semibold text-white/95 backdrop-blur-xs">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: activePlan.color }}
                        aria-hidden="true"
                      />
                      Plano: {activePlan.name}
                    </span>
                  )}
                </div>
              </div>

              {/* Lista em formato de pílulas com entrada escalonada */}
              <nav
                aria-label="Navegação do menu lateral"
                className="flex-1 overflow-y-auto px-2.5 pb-3 pt-1"
              >
                <ul className="space-y-1.5">
                  {mainItems.map((item, idx) => {
                    const Icon = item.icon;
                    const active = isRouteActive(pathname, item.href);
                    return (
                      <motion.li
                        key={item.href}
                        initial={
                          prefersReducedMotion ? false : { opacity: 0, x: -16 }
                        }
                        animate={{ opacity: 1, x: 0 }}
                        transition={
                          prefersReducedMotion
                            ? { duration: 0.01 }
                            : {
                                duration: DURATION.base,
                                ease: EASE_ENTER,
                                delay: getStaggerDelay(idx),
                              }
                        }
                      >
                        <motion.div
                          whileTap={prefersReducedMotion ? undefined : { scale: TAP_SCALE }}
                        >
                          <Link
                            href={item.href}
                            onClick={() => setDrawerOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className={`flex min-h-11 items-center gap-3 rounded-full px-3 py-1.5 text-sm transition-all ${
                              active
                                ? "bg-[var(--accent)]/16 font-bold text-[var(--fg)]"
                                : "font-medium text-[var(--fg)] hover:bg-[var(--surface-muted)]/80"
                            }`}
                          >
                            <span
                              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                                active
                                  ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs"
                                  : `${item.iconBg} ${item.iconColor}`
                              }`}
                            >
                              <Icon className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="truncate">{item.label}</span>
                          </Link>
                        </motion.div>
                      </motion.li>
                    );
                  })}
                </ul>

                <div className="my-2.5 border-t border-[var(--border)]/70" />

                <ul className="space-y-1.5">
                  {toolItems.map((item, idx) => {
                    const Icon = item.icon;
                    const active = isRouteActive(pathname, item.href);
                    return (
                      <motion.li
                        key={item.href}
                        initial={
                          prefersReducedMotion ? false : { opacity: 0, x: -16 }
                        }
                        animate={{ opacity: 1, x: 0 }}
                        transition={
                          prefersReducedMotion
                            ? { duration: 0.01 }
                            : {
                                duration: DURATION.base,
                                ease: EASE_ENTER,
                                delay: getStaggerDelay(mainItems.length + idx),
                              }
                        }
                      >
                        <motion.div
                          whileTap={prefersReducedMotion ? undefined : { scale: TAP_SCALE }}
                        >
                          <Link
                            href={item.href}
                            onClick={() => setDrawerOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className={`flex min-h-11 items-center gap-3 rounded-full px-3 py-1.5 text-sm transition-all ${
                              active
                                ? "bg-[var(--accent)]/16 font-bold text-[var(--fg)]"
                                : "font-medium text-[var(--fg)] hover:bg-[var(--surface-muted)]/80"
                            }`}
                          >
                            <span
                              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                                active
                                  ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs"
                                  : `${item.iconBg} ${item.iconColor}`
                              }`}
                            >
                              <Icon className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="truncate">{item.label}</span>
                          </Link>
                        </motion.div>
                      </motion.li>
                    );
                  })}
                </ul>

                <div className="my-2.5 border-t border-[var(--border)]/70" />

                <ul className="space-y-1.5">
                  <li>
                    <Link
                      href="/conta"
                      onClick={() => setDrawerOpen(false)}
                      aria-current={accountActive ? "page" : undefined}
                      className={`flex min-h-11 items-center gap-3 rounded-full px-3 py-1.5 text-sm transition-all ${
                        accountActive
                          ? "bg-[var(--accent)]/16 font-bold text-[var(--fg)]"
                          : "font-medium text-[var(--fg)] hover:bg-[var(--surface-muted)]/80"
                      }`}
                    >
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--accent)]">
                        <UserCircle2 className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>Minha Conta e Tema</span>
                    </Link>
                  </li>
                  <li>
                    <form
                      action={signOutLocalAction}
                      onSubmit={() => clearAllClientCache()}
                    >
                      <button
                        type="submit"
                        className="flex min-h-11 w-full items-center gap-3 rounded-full px-3 py-1.5 text-left text-sm font-medium text-[var(--danger)] transition-colors hover:bg-red-500/12"
                      >
                        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-500/12 text-[var(--danger)]">
                          <LogOut className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span>Sair da conta</span>
                      </button>
                    </form>
                  </li>
                </ul>
              </nav>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const prefersReducedMotion = useAppReducedMotion();
  const [salaryMenuPath, setSalaryMenuPath] = useState<string | null>(null);
  const [fabPulseCount, setFabPulseCount] = useState(0);

  const bottomItems = MOBILE_BOTTOM_HREFS.map((href) =>
    APP_NAV_ITEMS.find((item) => item.href === href),
  ).filter((item): item is (typeof APP_NAV_ITEMS)[number] => Boolean(item));

  const isInicio = isRouteActive(pathname, "/inicio");
  const isLancamentos = isRouteActive(pathname, "/lancamentos");
  const isPagamentos = isRouteActive(pathname, "/pagamentos");
  const showQuickAddFab = isInicio || isLancamentos || isPagamentos;
  const salaryMenuOpen = isPagamentos && salaryMenuPath === pathname;

  useEffect(() => {
    if (!salaryMenuOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSalaryMenuPath(null);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [salaryMenuOpen]);

  return (
    <>
      <AnimatePresence>
        {showQuickAddFab && salaryMenuOpen && (
          <motion.div
            key="salary-menu-backdrop"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{
              opacity: 0,
              transition: { duration: prefersReducedMotion ? 0.01 : DURATION.exit, ease: EASE_EXIT },
            }}
            transition={{ duration: prefersReducedMotion ? 0.01 : DURATION.base, ease: EASE_ENTER }}
            onClick={() => setSalaryMenuPath(null)}
            className="fixed inset-0 z-20 bg-black/28 backdrop-blur-[3px]"
          />
        )}
      </AnimatePresence>

      <MotionPopover
        open={showQuickAddFab && salaryMenuOpen}
        role="menu"
        ariaLabel="Adicionar em Salário e Renda"
        origin="bottom"
        className="glass-panel fixed bottom-36 right-4 z-30 flex w-56 flex-col gap-1.5 rounded-2xl p-2 shadow-2xl lg:bottom-22 lg:right-6"
      >
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setSalaryMenuPath(null);
            window.dispatchEvent(new CustomEvent("meubolso:new-salary"));
          }}
          className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
        >
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <Banknote className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>Nova renda</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setSalaryMenuPath(null);
            window.dispatchEvent(new CustomEvent("meubolso:new-pay-event"));
          }}
          className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
        >
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-400">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>Novo evento extra</span>
        </button>
      </MotionPopover>

      <AnimatePresence>
        {showQuickAddFab && isLancamentos && (
          <motion.button
            key="fab-lancamentos"
            type="button"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0, transition: { duration: 0.01 } }
                : { opacity: 0, scale: 0.85, transition: { duration: DURATION.exit, ease: EASE_EXIT } }
            }
            whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
            transition={SPRING_PILL}
            onClick={() => {
              setFabPulseCount((c) => c + 1);
              window.dispatchEvent(new CustomEvent("meubolso:new-item"));
            }}
            aria-label="Novo lançamento"
            title="Novo lançamento"
            className="fixed bottom-20 right-4 z-30 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-lg shadow-black/20 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 lg:bottom-6 lg:right-6 lg:h-13 lg:w-13"
          >
            <motion.span
              animate={prefersReducedMotion ? undefined : { rotate: fabPulseCount * 90 }}
              transition={SPRING_PILL}
              className="inline-flex items-center justify-center"
            >
              <Plus className="h-6 w-6" aria-hidden="true" />
            </motion.span>
          </motion.button>
        )}

        {showQuickAddFab && isPagamentos && (
          <motion.button
            key="fab-pagamentos"
            type="button"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0, transition: { duration: 0.01 } }
                : { opacity: 0, scale: 0.85, transition: { duration: DURATION.exit, ease: EASE_EXIT } }
            }
            whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
            transition={SPRING_PILL}
            onClick={() =>
              setSalaryMenuPath((prev) => (prev === pathname ? null : pathname))
            }
            aria-label="Adicionar renda ou evento extra"
            aria-expanded={salaryMenuOpen}
            aria-haspopup="menu"
            title="Adicionar renda ou evento extra"
            className="fixed bottom-20 right-4 z-30 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-lg shadow-black/20 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 lg:bottom-6 lg:right-6 lg:h-13 lg:w-13"
          >
            <motion.span
              animate={prefersReducedMotion ? undefined : { rotate: salaryMenuOpen ? 45 : 0 }}
              transition={SPRING_PILL}
              className="inline-flex items-center justify-center"
            >
              <Plus className="h-6 w-6" aria-hidden="true" />
            </motion.span>
          </motion.button>
        )}

        {showQuickAddFab && isInicio && (
          <motion.div
            key="fab-inicio"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0, transition: { duration: 0.01 } }
                : { opacity: 0, scale: 0.85, transition: { duration: DURATION.exit, ease: EASE_EXIT } }
            }
            whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
            transition={SPRING_PILL}
            className="fixed bottom-20 right-4 z-30 lg:bottom-6 lg:right-6"
          >
            <Link
              href="/lancamentos?novo=1"
              aria-label="Novo lançamento rápido"
              title="Novo lançamento rápido"
              className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-lg shadow-black/20 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 lg:h-13 lg:w-13"
            >
              <Plus className="h-6 w-6" aria-hidden="true" />
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="pointer-events-none fixed inset-x-0 bottom-3 z-20 px-3 lg:hidden">
      <nav
        aria-label="Navegação rápida mobile"
        className="pointer-events-auto mx-auto grid max-w-md grid-cols-5 gap-1 rounded-full border border-[var(--border)]/80 bg-[var(--surface)]/78 p-1.5 shadow-2xl shadow-black/20 backdrop-blur-xl ring-1 ring-black/5 dark:border-white/12 dark:bg-[#0f172a]/74 dark:shadow-black/45 dark:ring-white/10"
      >
        {bottomItems.map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className="relative flex min-h-12 flex-col items-center justify-center rounded-full px-1 text-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              {active && (
                <motion.span
                  layoutId="mobile-pill-active-indicator"
                  transition={
                    prefersReducedMotion ? { duration: 0.01 } : SPRING_PILL
                  }
                  className="absolute inset-0 rounded-full bg-[var(--accent)]/16"
                  aria-hidden="true"
                />
              )}
              <motion.span
                whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
                animate={
                  prefersReducedMotion
                    ? undefined
                    : { scale: active ? 1.1 : 1, y: active ? -1 : 0 }
                }
                transition={SPRING_PILL}
                className="relative z-10 flex flex-col items-center justify-center gap-0.5"
              >
                <Icon
                  className={`h-4 w-4 transition-colors ${
                    active ? "text-[var(--accent)]" : "text-[var(--fg-muted)]"
                  }`}
                  aria-hidden="true"
                />
                <span
                  className={`truncate transition-colors ${
                    active
                      ? "font-bold text-[var(--fg)]"
                      : "font-medium text-[var(--fg-muted)]"
                  }`}
                >
                  {item.shortLabel}
                </span>
              </motion.span>
            </Link>
          );
        })}
      </nav>
    </div>
    </>
  );
}
