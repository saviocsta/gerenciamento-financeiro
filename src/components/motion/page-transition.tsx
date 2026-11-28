"use client";

import { motion, useReducedMotion } from "framer-motion";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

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
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}
