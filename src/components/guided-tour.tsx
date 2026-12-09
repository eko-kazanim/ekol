"use client";

import { CircleHelp } from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { tourFor, TOURS, type TourKey, type TourStep } from "@/modules/tour/tours";

function findTarget(target: TourStep["target"]): HTMLElement | null {
  for (const name of [target ?? []].flat()) {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(name)}"]`)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

// Page content streams in after the menu, so wait (up to 3 s) for the first marked element.
async function availableSteps(key: TourKey) {
  const steps: TourStep[] = TOURS[key].steps;
  const targeted = steps.filter((s) => s.target);
  for (let waited = 0; waited < 3000 && targeted.length > 0; waited += 150) {
    if (targeted.some((s) => findTarget(s.target))) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  return steps.filter((s) => !s.target || findTarget(s.target));
}

type Rect = { top: number; left: number; width: number; height: number };
type Active = { key: TourKey; pathname: string; steps: TourStep[]; index: number };
const PAD = 6;

/** The help button for the current screen; also starts the screen's tour on the first visit. */
export function GuidedTour({ seen, onSeen }: { seen: string[]; onSeen: (key: TourKey) => void }) {
  const pathname = usePathname();
  const key = tourFor(pathname);
  const [state, setActive] = useState<Active | null>(null);
  // A tour belongs to the screen it started on; navigating away hides it.
  const active = state?.pathname === pathname ? state : null;
  const seenRef = useRef(new Set(seen));

  const start = useCallback(
    (key: TourKey) =>
      availableSteps(key).then((steps) => {
        if (steps.length > 0) setActive({ key, pathname, steps, index: 0 });
      }),
    [pathname],
  );

  useEffect(() => {
    if (key && !seenRef.current.has(key)) void start(key);
  }, [key, start]);

  const finish = useCallback(() => {
    if (!active) return;
    seenRef.current.add(active.key);
    onSeen(active.key);
    setActive(null);
  }, [active, onSeen]);

  const go = useCallback(
    (delta: number) => {
      if (!active) return;
      const index = active.index + delta;
      if (index >= active.steps.length) return finish();
      if (index >= 0) setActive({ ...active, index });
    },
    [active, finish],
  );

  if (!key) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => void start(key)}
        data-tour="help"
        className="rounded-md p-3 hover:bg-muted xl:p-2"
        aria-label="Bu ekranın tanıtımını göster"
      >
        <CircleHelp className="size-4" />
      </button>
      {/* Portalled out of the sticky header, whose stacking context would put the bottom bar on top. */}
      {active &&
        createPortal(
          <TourOverlay
            key={`${active.key}-${active.index}`}
            step={active.steps[active.index]}
            index={active.index}
            total={active.steps.length}
            onSkip={finish}
            onMove={go}
          />,
          document.body,
        )}
    </>
  );
}

function TourOverlay({
  step,
  index,
  total,
  onSkip,
  onMove,
}: {
  step: TourStep;
  index: number;
  total: number;
  onSkip: () => void;
  onMove: (delta: number) => void;
}) {
  const nextButton = useRef<HTMLButtonElement>(null);
  const rect = useTargetRect(step, nextButton);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onSkip();
      if (e.key === "ArrowRight") onMove(1);
      if (e.key === "ArrowLeft") onMove(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSkip, onMove]);

  return (
    <div className="fixed inset-0 z-50 print:hidden">
      {rect ? (
        <div
          aria-hidden
          className="pointer-events-none fixed rounded-xl ring-2 ring-primary transition-all duration-200"
          style={{
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.55)",
          }}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 bg-black/55" />
      )}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        className="fixed flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-3 rounded-xl border bg-background p-4 shadow-lg"
        style={popoverPosition(rect)}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="tour-title" className="font-semibold">
            {step.title}
          </h2>
          <span className="shrink-0 text-xs text-muted-foreground">
            {index + 1}/{total}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">{step.body}</p>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onSkip}>
            Atla
          </Button>
          <div className="ml-auto flex gap-2">
            {index > 0 && (
              <Button variant="outline" size="sm" onClick={() => onMove(-1)}>
                Geri
              </Button>
            )}
            <Button ref={nextButton} size="sm" onClick={() => onMove(1)}>
              {index === total - 1 ? "Bitir" : "İleri"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Follows the step's target while it scrolls into view and while the layout settles.
function useTargetRect(step: TourStep, focus: RefObject<HTMLButtonElement | null>) {
  const [rect, setRect] = useState<Rect | null>(null);
  useEffect(() => {
    const el = findTarget(step.target);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    focus.current?.focus();
    let frame = 0;
    const track = () => {
      const r = el?.getBoundingClientRect();
      setRect((prev) =>
        !r
          ? null
          : prev && prev.top === r.top && prev.left === r.left && prev.width === r.width && prev.height === r.height
            ? prev
            : { top: r.top, left: r.left, width: r.width, height: r.height },
      );
      frame = requestAnimationFrame(track);
    };
    frame = requestAnimationFrame(track);
    return () => cancelAnimationFrame(frame);
  }, [step, focus]);
  return rect;
}

// Below the target when it fits, otherwise above; centred when the step has no target.
function popoverPosition(rect: Rect | null): React.CSSProperties {
  if (!rect) return { top: "50%", left: "50%", transform: "translate(-50%, -50%)" };
  const width = Math.min(352, window.innerWidth - 32);
  const left = Math.min(Math.max(rect.left, 16), window.innerWidth - width - 16);
  const below = rect.top + rect.height + PAD + 12;
  if (below + 200 < window.innerHeight) return { top: below, left };
  if (rect.top - PAD - 12 > 200) return { bottom: window.innerHeight - rect.top + PAD + 12, left };
  // A target taller than the screen: keep the box at the bottom edge.
  return { bottom: 16, left };
}
