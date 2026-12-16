import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent, type FocusEvent } from "react";
import { createPortal } from "react-dom";

export const ChartPeriod = createContext("");

interface Anchor {
  target: Element;
  x: number;
  y: number;
}

export function useChartHover<T>() {
  const [hover, setHover] = useState<(Anchor & { value: T }) | null>(null);
  function bind(value: T) {
    const clear = () => setHover(null);
    return {
      onPointerEnter: (event: PointerEvent<Element>) => {
        setHover({ value, target: event.currentTarget, x: event.clientX, y: event.clientY });
      },
      onFocus: (event: FocusEvent<Element>) => {
        if (!event.currentTarget.matches(":focus-visible")) return;
        const rect = event.currentTarget.getBoundingClientRect();
        setHover({ value, target: event.currentTarget, x: rect.left + rect.width / 2, y: rect.top });
      },
      onPointerLeave: clear,
      onPointerCancel: clear,
      onBlur: clear,
      onClickCapture: clear,
    };
  }
  return { hover, bind };
}

export function ChartTooltip({ anchor, period, children }: { anchor: Anchor; period?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const range = useContext(ChartPeriod);
  const chart = anchor.target.closest<HTMLElement>("[data-voc-chart]")!;
  useLayoutEffect(() => {
    const tip = ref.current!;
    const bounds = chart.getBoundingClientRect();
    const left = Math.max(8, bounds.left + 8);
    const right = Math.min(innerWidth, bounds.right) - 8;
    const top = Math.max(8, bounds.top + 8, (document.querySelector("[data-voc-filterbar]")?.getBoundingClientRect().bottom ?? 0) + 4);
    tip.style.maxWidth = `${right - left}px`;
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    const x = anchor.x + width + 16 < right ? anchor.x + 16 : anchor.x - width - 16;
    const bottom = Math.min(innerHeight, bounds.bottom) - height - 8;
    tip.style.left = `${Math.max(left, Math.min(x, right - width))}px`;
    tip.style.top = `${Math.max(8, Math.min(bottom, Math.max(top, anchor.y - height / 2)))}px`;
    tip.hidden = false;
    const hide = () => { tip.hidden = true; };
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [anchor, chart]);

  return createPortal(
    <div role="tooltip" ref={ref} data-voc-chart-tooltip={chart.dataset.vocChart}
      className="voc-lg-tooltip fixed z-40 space-y-1 px-3 py-2 text-ui-caption tabular-nums text-ink">
      {children}
      <p className="voc-period">{(period ?? range).replace(" 至 ", " 至\n")} (UTC+8)</p>
      <p className="border-t border-line-soft pt-1 text-accent-ink">点击下钻原评 →</p>
    </div>,
    document.body,
  );
}
