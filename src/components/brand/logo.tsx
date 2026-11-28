import { Wallet } from "lucide-react";
import Link from "next/link";

interface LogoProps {
  href?: string;
  size?: "sm" | "md";
}

export function Logo({ href = "/", size = "md" }: LogoProps) {
  const iconSize = size === "sm" ? "h-4 w-4" : "h-5 w-5";
  const boxSize = size === "sm" ? "h-8 w-8 rounded-lg" : "h-9 w-9 rounded-xl";
  const textSize = size === "sm" ? "text-base" : "text-lg";

  return (
    <Link
      href={href}
      className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg font-semibold tracking-tight text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2"
    >
      <span
        className={`inline-flex shrink-0 ${boxSize} items-center justify-center bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm`}
        aria-hidden="true"
      >
        <Wallet className={iconSize} />
      </span>
      <span className={`${textSize} whitespace-nowrap`}>Meu Bolso</span>
    </Link>
  );
}
