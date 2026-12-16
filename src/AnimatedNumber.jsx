import React, { useEffect, useRef, useState } from "react";

export default function AnimatedNumber({
  value = 0,
  duration = 650,
  decimals = 0,
  locale = "id-ID",
  prefix = "",
  suffix = "",
}) {
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [displayVal, setDisplayVal] = useState(0);
  const prevTargetRef = useRef(0);

  useEffect(() => {
    const startVal = prevTargetRef.current;
    prevTargetRef.current = target;
    if (startVal === target) {
      setDisplayVal(target);
      return;
    }

    let rafId = null;
    const startTime = performance.now();

    const step = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / Math.max(120, duration));
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = startVal + (target - startVal) * eased;
      setDisplayVal(current);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplayVal(target);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [target, duration]);

  const formatted =
    decimals > 0
      ? Number(displayVal || 0).toFixed(decimals)
      : Math.round(Number(displayVal || 0)).toLocaleString(locale);

  return (
    <span>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
