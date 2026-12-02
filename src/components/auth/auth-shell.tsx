import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg)] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mx-auto flex w-full max-w-md items-center justify-between pb-6">
        <Logo href="/" />
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
        <div
          style={{ ["--i" as string]: 0 }}
          className="anim-rise rounded-[24px] border-[0.5px] border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8"
        >
          <div className="mb-6 space-y-1.5">
            <h1 className="text-[22px] font-medium tracking-tight text-[var(--fg)]">
              {title}
            </h1>
            <p className="text-[14px] font-normal text-[var(--fg-muted)]">{subtitle}</p>
          </div>
          {children}
        </div>
        {footer && (
          <div className="mt-6 text-center text-[14px] font-normal text-[var(--fg-muted)]">
            {footer}
          </div>
        )}
      </main>
    </div>
  );
}
