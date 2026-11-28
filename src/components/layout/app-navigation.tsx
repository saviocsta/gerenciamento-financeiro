"use client";

import {
  Banknote,
  BarChart3,
  FolderKanban,
  Home,
  ListChecks,
  Sparkles,
  Tag,
  TrendingUp,
  UserCircle2,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export const APP_NAV_ITEMS = [
  {
    href: "/inicio",
    label: "Início",
    shortLabel: "Início",
    description: "Resumo do saldo e quanto sobra por dia até o próximo salário",
    icon: Home,
  },
  {
    href: "/pagamentos",
    label: "Salário e Renda",
    shortLabel: "Salário",
    description:
      "Cadastre o salário que você ganha por mês, dia útil, 13º, férias e renda extra",
    icon: Banknote,
  },
  {
    href: "/lancamentos",
    label: "Gastos e Entradas",
    shortLabel: "Gastos",
    description: "Registre despesas, contas fixas, compras e entradas extras",
    icon: ListChecks,
  },
  {
    href: "/planejar",
    label: "Previsão e Metas",
    shortLabel: "Previsão",
    description: "Parcelamentos, previsão de saldo futuro, calendário e metas",
    icon: TrendingUp,
  },
  {
    href: "/categorias",
    label: "Categorias e Cartões",
    shortLabel: "Cartões",
    description: "Limites mensais por categoria e faturas dos cartões de crédito",
    icon: Tag,
  },
  {
    href: "/relatorios",
    label: "Relatórios e Planilhas",
    shortLabel: "Relat.",
    description: "Gráficos, importar planilhas/extratos (XLSX, CSV, OFX) e exportar",
    icon: BarChart3,
  },
  {
    href: "/ia",
    label: "Assistente IA",
    shortLabel: "IA",
    description: "Dicas de economia em R$, chat do planejamento e categorização",
    icon: Sparkles,
  },
  {
    href: "/planejamentos",
    label: "Meus Planos",
    shortLabel: "Planos",
    description: "Criar, duplicar, arquivar e comparar planejamentos separados",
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

export function AppHeaderNavBar() {
  const pathname = usePathname();

  return (
    <div className="border-t border-[var(--border)] bg-[var(--surface)]/95">
      <nav
        aria-label="Navegação principal do aplicativo"
        className="mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto px-4 py-2 sm:px-6 md:flex-wrap md:overflow-visible"
      >
        {APP_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              title={item.description}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                active
                  ? "border-2 border-[var(--accent)] bg-[var(--accent)]/12 font-bold text-[var(--fg)] shadow-xs"
                  : "border border-transparent font-medium text-[var(--fg-muted)] hover:border-[var(--border)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
              }`}
            >
              <Icon
                className={`h-3.5 w-3.5 shrink-0 ${
                  active ? "text-[var(--accent)]" : "text-[var(--fg-muted)]"
                }`}
                aria-hidden="true"
              />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function AccountNavButton() {
  const pathname = usePathname();
  const active = isRouteActive(pathname, "/conta");

  return (
    <Link
      href="/conta"
      aria-label="Perfil e segurança da conta"
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
        active
          ? "border-2 border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--fg)]"
          : "border border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--surface-muted)]"
      }`}
    >
      <UserCircle2
        className="h-4 w-4 shrink-0 text-[var(--accent)]"
        aria-hidden="true"
      />
      <span className="ml-1.5 hidden sm:inline">Conta</span>
    </Link>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const bottomItems = MOBILE_BOTTOM_HREFS.map((href) =>
    APP_NAV_ITEMS.find((item) => item.href === href),
  ).filter((item): item is (typeof APP_NAV_ITEMS)[number] => Boolean(item));

  return (
    <nav
      aria-label="Navegação mobile"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md lg:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 gap-1 px-1.5 py-1.5">
        {bottomItems.map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] transition-colors ${
                active
                  ? "border-2 border-[var(--accent)] bg-[var(--accent)]/12 font-bold text-[var(--fg)]"
                  : "border border-transparent font-medium text-[var(--fg-muted)]"
              }`}
            >
              <Icon
                className={`h-4 w-4 ${
                  active ? "text-[var(--accent)]" : "text-[var(--fg-muted)]"
                }`}
                aria-hidden="true"
              />
              <span className="truncate">{item.shortLabel}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
