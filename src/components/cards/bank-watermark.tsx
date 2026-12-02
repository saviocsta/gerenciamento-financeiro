"use client";

import { useState } from "react";
import { normalizeBankSlug } from "@/lib/finance/bank-visuals";

export function BankWatermark({
  bankName,
  inkColor = "#FFFFFF",
  sizeClass = "h-[148px] max-w-[200px]",
}: {
  bankName: string;
  inkColor?: string;
  sizeClass?: string;
}) {
  const slug = normalizeBankSlug(bankName);
  const [stage, setStage] = useState<"png" | "svg" | "abstract">("png");

  if (stage !== "abstract") {
    const src = `/assets/banks/${slug}.${stage}`;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        key={`${slug}-${stage}`}
        src={src}
        alt=""
        aria-hidden="true"
        onError={() =>
          setStage((prev) => (prev === "png" ? "svg" : "abstract"))
        }
        className={`pointer-events-none absolute -right-6 top-1/2 z-0 w-auto -translate-y-1/2 select-none object-contain opacity-[0.11] brightness-0 invert ${sizeClass}`}
      />
    );
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 180 180"
      className="pointer-events-none absolute -right-7 top-1/2 z-0 h-40 w-40 -translate-y-1/2 select-none opacity-[0.10]"
      fill="none"
    >
      <rect x="34" y="18" width="128" height="128" rx="44" fill={inkColor} />
      <circle cx="52" cy="128" r="40" fill={inkColor} fillOpacity="0.6" />
    </svg>
  );
}
