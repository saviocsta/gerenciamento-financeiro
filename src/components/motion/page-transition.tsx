"use client";

import { motion, useReducedMotion } from "framer-motion";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { PAGE_ANIMATE, PAGE_INITIAL, PAGE_TRANSITION } from "@/lib/motion";

export function PageTransition({
  children,
  reducedMotionPreference,
}: {
  children: ReactNode;
  reducedMotionPreference: boolean;
}) {
  const pathname = usePathname();
  const osReduced = useReducedMotion();
  const shouldReduce = Boolean(osReduced || reducedMotionPreference);

  if (shouldReduce) {
    return <div>{children}</div>;
  }

  return (
    <motion.div
      key={pathname}
      initial={PAGE_INITIAL}
      animate={PAGE_ANIMATE}
      transition={PAGE_TRANSITION}
    >
      {children}
    </motion.div>
  );
}
