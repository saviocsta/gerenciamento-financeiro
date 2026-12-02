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
  MoreHorizontal,
  Plus,
  Redo2,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Undo2,
  UserCircle2,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { signOutLocalAction } from "@/app/actions/auth";
import {
  redoLastTransactionAction,
  undoLastTransactionAction,
} from "@/app/actions/transactions";
import { Logo } from "@/components/brand/logo";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import { FloatingToast, MotionPopover } from "@/components/motion/primitives";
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
    description: "Resumo do saldo e quanto sobra por dia até o próximo salário",
    icon: Home,
  },
  {
    href: "/pagamentos",
    label: "Salário e Renda",
    shortLabel: "Salário",
    group: "main",
    description:
      "Cadastre o salário que você ganha por mês, dia útil, 13º, férias e renda extra",
    icon: Banknote,
  },
  {
    href: "/lancamentos",
    label: "Gastos e Entradas",
    shortLabel: "Gastos",
    group: "main",
    description: "Registre despesas, contas fixas, compras e entradas extras",
    icon: ListChecks,
  },
  {
    href: "/planejar",
    label: "Previsão e Metas",
    shortLabel: "Previsão",
    group: "main",
    description: "Parcelamentos, previsão de saldo futuro, calendário e metas",
    icon: TrendingUp,
  },
  {
    href: "/ia",
    label: "Assistente IA",
    shortLabel: "IA",
    group: "main",
    description: "Dicas de economia em R$, chat do planejamento e categorização",
    icon: Sparkles,
  },
  {
    href: "/categorias",
    label: "Categorias e Cartões",
    shortLabel: "Cartões",
    group: "organize",
    description: "Limites mensais por categoria e faturas dos cartões de crédito",
    icon: Tag,
  },
  {
    href: "/relatorios",
    label: "Relatórios e Planilhas",
    shortLabel: "Relat.",
    group: "organize",
    description: "Gráficos, importar planilhas/extratos (XLSX, CSV, OFX) e exportar",
    icon: BarChart3,
  },
  {
    href: "/planejamentos",
    label: "Planejamentos",
    shortLabel: "Planejamentos",
    group: "organize",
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
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [headerNotice, setHeaderNotice] = useState<{
    message: string;
    variant: "success" | "error" | "info";
  } | null>(null);
  const [isHeaderPending, startHeaderTransition] = useTransition();
  const prefersReducedMotion = useAppReducedMotion();

  const isOnLancamentos = isRouteActive(pathname, "/lancamentos");

  function handleHeaderUndo() {
    setMoreMenuOpen(false);
    if (isOnLancamentos) {
      window.dispatchEvent(new CustomEvent("meubolso:undo"));
      return;
    }
    if (!activePlan) return;
    startHeaderTransition(async () => {
      const res = await undoLastTransactionAction(activePlan.id);
      if (res.ok) {
        setHeaderNotice({
          message: res.message ?? "Última alteração desfeita.",
          variant: "success",
        });
        router.refresh();
      } else {
        setHeaderNotice({
          message: res.message ?? "Não há alterações para desfazer.",
          variant: "info",
        });
      }
    });
  }

  function handleHeaderRedo() {
    setMoreMenuOpen(false);
    if (isOnLancamentos) {
      window.dispatchEvent(new CustomEvent("meubolso:redo"));
      return;
    }
    if (!activePlan) return;
    startHeaderTransition(async () => {
      const res = await redoLastTransactionAction(activePlan.id);
      if (res.ok) {
        setHeaderNotice({
          message: res.message ?? "Alteração refeita.",
          variant: "success",
        });
        router.refresh();
      } else {
        setHeaderNotice({
          message: res.message ?? "Não há alterações para refazer.",
          variant: "info",
        });
      }
    });
  }

  function handleHeaderTrash() {
    setMoreMenuOpen(false);
    if (isOnLancamentos) {
      window.dispatchEvent(new CustomEvent("meubolso:toggle-trash"));
      return;
    }
    router.push("/lancamentos?lixeira=1");
  }

  useEffect(() => {
    if (!moreMenuOpen) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMoreMenuOpen(false);
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [moreMenuOpen]);

  const initials = getUserInitials(userName, userEmail);
  const displayName = userName.trim() || userEmail.split("@")[0] || "Usuário";
  const currentNavItem = APP_NAV_ITEMS.find((item) =>
    isRouteActive(pathname, item.href),
  );
  const currentPageLabel =
    currentNavItem?.label ??
    (isRouteActive(pathname, "/conta") ? "Minha Conta" : "Meu Bolso");

  const mainItems = APP_NAV_ITEMS.filter((i) => i.group === "main");
  const organizeItems = APP_NAV_ITEMS.filter((i) => i.group === "organize");
  const accountActive = isRouteActive(pathname, "/conta");
  const isOnInicio = isRouteActive(pathname, "/inicio");

  function handleEditScreen() {
    setDrawerOpen(false);
    if (isOnInicio) {
      window.dispatchEvent(new CustomEvent("meubolso:toggle-edit-dashboard"));
      return;
    }
    router.push("/inicio?editar=1");
  }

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
      {/* SIDEBAR FIXA NO DESKTOP (mesmo visual limpo do menu lateral) */}
      <aside
        aria-label="Barra lateral de navegação"
        className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r-[0.5px] border-[var(--border)] bg-[var(--surface)] lg:flex"
      >
        <div className="flex h-14 items-center justify-between border-b-[0.5px] border-[var(--border)] px-4">
          <Logo href="/inicio" size="sm" />
          <PrivacyToggleButton compact />
        </div>

        {/* Perfil simples sem degradê + Seletor de plano logo abaixo */}
        <div className="space-y-3 border-b-[0.5px] border-[var(--border)] px-3.5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--active-surface)] text-[14px] font-medium text-[var(--accent)]">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium text-[var(--fg)]">
                {displayName}
              </p>
              <p className="truncate text-[12px] font-normal text-[var(--fg-muted)]">
                {userEmail}
              </p>
            </div>
          </div>

          <PlanSwitcher
            activePlans={activePlans}
            activePlan={activePlan}
            fullWidth
          />
        </div>

        {/* Três grupos com divisórias: Principal, Organizar e Conta */}
        <nav
          aria-label="Navegação principal do aplicativo"
          className="flex-1 overflow-y-auto px-3 py-3"
        >
          <div>
            <p className="mb-1.5 px-3 text-[12px] font-normal text-[var(--fg-muted)]">
              Principal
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
                      className={`group relative flex min-h-10 items-center gap-3 rounded-full px-3 py-2 text-[14px] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2 ${
                        active
                          ? "font-medium text-[var(--accent)]"
                          : "font-normal text-[var(--fg)] hover:bg-[var(--surface-muted)]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="desktop-nav-active-pill"
                          transition={
                            prefersReducedMotion ? { duration: 0.01 } : SPRING_PILL
                          }
                          className="absolute inset-0 rounded-full bg-[var(--active-surface)]"
                          aria-hidden="true"
                        />
                      )}
                      <Icon
                        className={`relative z-10 h-[18px] w-[18px] shrink-0 transition-colors ${
                          active ? "text-[var(--accent)]" : "text-[var(--fg-muted)]"
                        }`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="relative z-10 truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="my-3 border-t-[0.5px] border-[var(--border)]" />

          <div>
            <p className="mb-1.5 px-3 text-[12px] font-normal text-[var(--fg-muted)]">
              Organizar
            </p>
            <ul className="space-y-1">
              {organizeItems.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      title={item.description}
                      aria-current={active ? "page" : undefined}
                      className={`group relative flex min-h-10 items-center gap-3 rounded-full px-3 py-2 text-[14px] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2 ${
                        active
                          ? "font-medium text-[var(--accent)]"
                          : "font-normal text-[var(--fg)] hover:bg-[var(--surface-muted)]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="desktop-nav-active-pill"
                          transition={
                            prefersReducedMotion ? { duration: 0.01 } : SPRING_PILL
                          }
                          className="absolute inset-0 rounded-full bg-[var(--active-surface)]"
                          aria-hidden="true"
                        />
                      )}
                      <Icon
                        className={`relative z-10 h-[18px] w-[18px] shrink-0 transition-colors ${
                          active ? "text-[var(--accent)]" : "text-[var(--fg-muted)]"
                        }`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="relative z-10 truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="my-3 border-t-[0.5px] border-[var(--border)]" />

          <div>
            <p className="mb-1.5 px-3 text-[12px] font-normal text-[var(--fg-muted)]">
              Conta
            </p>
            <ul className="space-y-1">
              <li>
                <button
                  type="button"
                  onClick={handleEditScreen}
                  className="flex min-h-10 w-full items-center gap-3 rounded-full px-3 py-2 text-left text-[14px] font-normal text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
                >
                  <SlidersHorizontal
                    className="h-[18px] w-[18px] shrink-0 text-[var(--fg-muted)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="truncate">Editar tela</span>
                </button>
              </li>
              <li>
                <Link
                  href="/conta"
                  aria-current={accountActive ? "page" : undefined}
                  className={`group relative flex min-h-10 items-center gap-3 rounded-full px-3 py-2 text-[14px] transition-colors ${
                    accountActive
                      ? "bg-[var(--active-surface)] font-medium text-[var(--accent)]"
                      : "font-normal text-[var(--fg)] hover:bg-[var(--surface-muted)]"
                  }`}
                >
                  <UserCircle2
                    className={`h-[18px] w-[18px] shrink-0 ${
                      accountActive ? "text-[var(--accent)]" : "text-[var(--fg-muted)]"
                    }`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="truncate">Minha Conta e Tema</span>
                </Link>
              </li>
              <li>
                <form
                  action={signOutLocalAction}
                  onSubmit={() => clearAllClientCache()}
                >
                  <button
                    type="submit"
                    aria-label="Sair da conta"
                    className="flex min-h-10 w-full items-center gap-3 rounded-full px-3 py-2 text-left text-[14px] font-normal text-[var(--danger)] transition-colors hover:bg-[var(--danger)]/10"
                  >
                    <LogOut
                      className="h-[18px] w-[18px] shrink-0 text-[var(--danger)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span className="truncate">Sair da conta</span>
                  </button>
                </form>
              </li>
            </ul>
          </div>
        </nav>
      </aside>

      {/* CABEÇALHO COMPACTO MOBILE: Menu, Título, Olho e "⋯" (Desfazer, Refazer, Lixeira) */}
      <FloatingToast
        message={headerNotice?.message ?? null}
        variant={headerNotice?.variant ?? "info"}
        onDismiss={() => setHeaderNotice(null)}
      />
      <div className="sticky top-0 z-20 border-b-[0.5px] border-[var(--border)] bg-[var(--bg)]/88 px-[14px] py-2 backdrop-blur-xl lg:hidden">
        <motion.header
          initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: DURATION.base, ease: EASE_ENTER }}
          className="relative flex h-10 items-center justify-between gap-2"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Abrir menu lateral"
              aria-expanded={drawerOpen}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)]"
            >
              <Menu className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <AnimatePresence mode="wait" initial={false}>
                <motion.h1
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
                  className="truncate text-[16px] font-medium leading-tight text-[var(--fg)]"
                >
                  {currentPageLabel}
                </motion.h1>
              </AnimatePresence>
            </div>
          </div>

          <div className="relative flex shrink-0 items-center gap-1.5">
            <PrivacyToggleButton compact />
            <button
              type="button"
              onClick={() => setMoreMenuOpen((prev) => !prev)}
              aria-label="Mais ações"
              aria-haspopup="menu"
              aria-expanded={moreMenuOpen}
              title="Mais ações"
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-[0.5px] transition-colors ${
                moreMenuOpen
                  ? "border-[var(--accent)]/50 bg-[var(--active-surface)] text-[var(--accent)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)]"
              }`}
            >
              <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>

            {moreMenuOpen && (
              <div
                className="fixed inset-0 z-20"
                aria-hidden="true"
                onClick={() => setMoreMenuOpen(false)}
              />
            )}

            <MotionPopover
              open={moreMenuOpen}
              role="menu"
              ariaLabel="Ações rápidas"
              origin="top"
              className="glass-panel absolute right-0 top-11 z-30 w-48 rounded-[20px] p-1.5 shadow-xl"
            >
              <button
                type="button"
                role="menuitem"
                disabled={isHeaderPending}
                onClick={handleHeaderUndo}
                className="flex min-h-10 w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-[14px] font-normal text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)] disabled:opacity-50"
              >
                <Undo2 className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
                <span>Desfazer</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={isHeaderPending}
                onClick={handleHeaderRedo}
                className="flex min-h-10 w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-[14px] font-normal text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)] disabled:opacity-50"
              >
                <Redo2 className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
                <span>Refazer</span>
              </button>
              <div className="my-1 border-t-[0.5px] border-[var(--border)]" />
              <button
                type="button"
                role="menuitem"
                onClick={handleHeaderTrash}
                className="flex min-h-10 w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-[14px] font-normal text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                <Trash2 className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
                <span>Lixeira</span>
              </button>
            </MotionPopover>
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
              className="absolute inset-y-3 left-3 flex w-[84vw] max-w-[308px] flex-col overflow-hidden rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)]/95 shadow-2xl shadow-black/45 backdrop-blur-2xl"
            >
              {/* Perfil simples: avatar, nome e e-mail (sem cabeçalho verde com degradê) + seletor de plano logo abaixo */}
              <div className="space-y-3.5 border-b-[0.5px] border-[var(--border)] px-4 pb-4 pt-4">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--active-surface)] text-[15px] font-medium text-[var(--accent)]">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium leading-snug text-[var(--fg)]">
                        {displayName}
                      </p>
                      <p className="truncate text-[12px] font-normal text-[var(--fg-muted)]">
                        {userEmail}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    aria-label="Fechar menu lateral"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <PlanSwitcher
                  activePlans={activePlans}
                  activePlan={activePlan}
                  fullWidth
                />
              </div>

              {/* Três grupos com divisórias: Principal, Organizar e Conta — ícones em um tom só */}
              <nav
                aria-label="Navegação do menu lateral"
                className="flex-1 overflow-y-auto px-3 py-3"
              >
                <p className="mb-1.5 px-3 text-[12px] font-normal text-[var(--fg-muted)]">
                  Principal
                </p>
                <ul className="space-y-1">
                  {mainItems.map((item, idx) => {
                    const Icon = item.icon;
                    const active = isRouteActive(pathname, item.href);
                    return (
                      <motion.li
                        key={item.href}
                        initial={
                          prefersReducedMotion ? false : { opacity: 0, x: -14 }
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
                            className={`flex min-h-11 items-center gap-3 rounded-full px-3.5 py-2 text-[14px] transition-colors ${
                              active
                                ? "bg-[var(--active-surface)] font-medium text-[var(--accent)]"
                                : "font-normal text-[var(--fg)] hover:bg-[var(--surface-muted)]"
                            }`}
                          >
                            <Icon
                              className={`h-[18px] w-[18px] shrink-0 ${
                                active ? "text-[var(--accent)]" : "text-[var(--fg-muted)]"
                              }`}
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.label}</span>
                          </Link>
                        </motion.div>
                      </motion.li>
                    );
                  })}
                </ul>

                <div className="my-3 border-t-[0.5px] border-[var(--border)]" />

                <p className="mb-1.5 px-3 text-[12px] font-normal text-[var(--fg-muted)]">
                  Organizar
                </p>
                <ul className="space-y-1">
                  {organizeItems.map((item, idx) => {
                    const Icon = item.icon;
                    const active = isRouteActive(pathname, item.href);
                    return (
                      <motion.li
                        key={item.href}
                        initial={
                          prefersReducedMotion ? false : { opacity: 0, x: -14 }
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
                            className={`flex min-h-11 items-center gap-3 rounded-full px-3.5 py-2 text-[14px] transition-colors ${
                              active
                                ? "bg-[var(--active-surface)] font-medium text-[var(--accent)]"
                                : "font-normal text-[var(--fg)] hover:bg-[var(--surface-muted)]"
                            }`}
                          >
                            <Icon
                              className={`h-[18px] w-[18px] shrink-0 ${
                                active ? "text-[var(--accent)]" : "text-[var(--fg-muted)]"
                              }`}
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.label}</span>
                          </Link>
                        </motion.div>
                      </motion.li>
                    );
                  })}
                </ul>

                <div className="my-3 border-t-[0.5px] border-[var(--border)]" />

                <p className="mb-1.5 px-3 text-[12px] font-normal text-[var(--fg-muted)]">
                  Conta
                </p>
                <ul className="space-y-1">
                  <li>
                    <button
                      type="button"
                      onClick={handleEditScreen}
                      className="flex min-h-11 w-full items-center gap-3 rounded-full px-3.5 py-2 text-left text-[14px] font-normal text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
                    >
                      <SlidersHorizontal
                        className="h-[18px] w-[18px] shrink-0 text-[var(--fg-muted)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>Editar tela</span>
                    </button>
                  </li>
                  <li>
                    <Link
                      href="/conta"
                      onClick={() => setDrawerOpen(false)}
                      aria-current={accountActive ? "page" : undefined}
                      className={`flex min-h-11 items-center gap-3 rounded-full px-3.5 py-2 text-[14px] transition-colors ${
                        accountActive
                          ? "bg-[var(--active-surface)] font-medium text-[var(--accent)]"
                          : "font-normal text-[var(--fg)] hover:bg-[var(--surface-muted)]"
                      }`}
                    >
                      <UserCircle2
                        className={`h-[18px] w-[18px] shrink-0 ${
                          accountActive ? "text-[var(--accent)]" : "text-[var(--fg-muted)]"
                        }`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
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
                        className="flex min-h-11 w-full items-center gap-3 rounded-full px-3.5 py-2 text-left text-[14px] font-normal text-[var(--danger)] transition-colors hover:bg-[var(--danger)]/10"
                      >
                        <LogOut
                          className="h-[18px] w-[18px] shrink-0 text-[var(--danger)]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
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
            className="fixed bottom-20 right-[14px] z-30 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--fab-bg)] text-[var(--fab-fg)] shadow-lg shadow-black/30 hover:opacity-95 focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2 lg:bottom-6 lg:right-6 lg:h-13 lg:w-13"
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
            className="fixed bottom-20 right-[14px] z-30 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--fab-bg)] text-[var(--fab-fg)] shadow-lg shadow-black/30 hover:opacity-95 focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2 lg:bottom-6 lg:right-6 lg:h-13 lg:w-13"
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
            className="fixed bottom-20 right-[14px] z-30 lg:bottom-6 lg:right-6"
          >
            <Link
              href="/lancamentos?novo=1"
              aria-label="Novo lançamento rápido"
              title="Novo lançamento rápido"
              className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--fab-bg)] text-[var(--fab-fg)] shadow-lg shadow-black/30 hover:opacity-95 focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2 lg:h-13 lg:w-13"
            >
              <Plus className="h-6 w-6" aria-hidden="true" />
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="pointer-events-none fixed inset-x-0 bottom-3 z-20 px-[14px] lg:hidden">
      <nav
        aria-label="Navegação rápida mobile"
        className="pointer-events-auto mx-auto grid max-w-md grid-cols-5 gap-1 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--surface)]/90 p-1.5 shadow-xl shadow-black/35 backdrop-blur-xl"
      >
        {bottomItems.map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className="relative flex min-h-12 flex-col items-center justify-center rounded-full px-1 text-[11px] focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2"
            >
              {active && (
                <motion.span
                  layoutId="mobile-pill-active-indicator"
                  transition={
                    prefersReducedMotion ? { duration: 0.01 } : SPRING_PILL
                  }
                  className="absolute inset-0 rounded-full bg-[var(--active-surface)]"
                  aria-hidden="true"
                />
              )}
              <motion.span
                whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
                animate={
                  prefersReducedMotion
                    ? undefined
                    : { scale: active ? 1.08 : 1, y: active ? -1 : 0 }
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
                      ? "font-medium text-[var(--accent)]"
                      : "font-normal text-[var(--fg-muted)]"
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
