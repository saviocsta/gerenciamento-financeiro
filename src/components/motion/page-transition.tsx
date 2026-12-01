"use client";

import { motion } from "framer-motion";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import {
  DURATION,
  EASE_ENTER,
  getRouteSlideDirection,
} from "@/lib/motion";

export function PageTransition({
  children,
  reducedMotionPreference,
}: {
  children: ReactNode;
  reducedMotionPreference: boolean;
}) {
  const pathname = usePathname();
  const appReduced = useAppReducedMotion();
  const shouldReduce = Boolean(appReduced || reducedMotionPreference);

  const [navTrack, setNavTrack] = useState<{
    pathname: string;
    direction: 1 | -1 | 0;
  }>({ pathname, direction: 0 });

  let direction = navTrack.direction;
  if (navTrack.pathname !== pathname) {
    direction = getRouteSlideDirection(navTrack.pathname, pathname);
    setNavTrack({ pathname, direction });
  }

  if (shouldReduce) {
    return <div>{children}</div>;
  }

  const initialX = direction === 0 ? 0 : direction * 22;
  const initialY = direction === 0 ? 8 : 0;

  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0, x: initialX, y: initialY }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ duration: DURATION.base, ease: EASE_ENTER }}
    >
      {children}
    </motion.div>
  );
}
