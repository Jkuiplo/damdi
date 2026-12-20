import { tr } from "../i18n";
import {
  createContext, useCallback, useContext, useEffect, useId, useRef, useState,
  type MutableRefObject, type PointerEvent as ReactPointerEvent, type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { REDUCED_MOTION, useMediaQuery, WIDE } from "../lib/useMediaQuery";
import { IconButton } from "./ui";

/**
 * Every dialog, sheet and drawer in the app.
 *
 *  kind "panel": bottom sheet on phones, right-side drawer from 768 px (details, edit forms)
 *  kind "modal": small centered box (short confirmations)
 *  kind "chat":  full-screen sheet on phones, a panel growing out of the launcher on wider screens
 *
 * Closing (Escape, the backdrop, the close button, swiping a sheet down, or useOverlayClose())
 * plays the exit animation first and calls onClose afterwards, so the parent unmounts it then.
 * Keyboard focus moves in when it opens, stays inside (Tab wraps) and goes back where it was.
 * The page behind does not scroll; html keeps its scrollbar gutter, so nothing shifts.
 */
type Kind = "panel" | "modal" | "chat";
type Mode = "sheet" | "drawer" | "modal" | "pop";

const CloseContext = createContext<() => void>(() => {});
/** Close the surrounding overlay with its exit animation (for Cancel / Done buttons inside it). */
export const useOverlayClose = () => useContext(CloseContext);

const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const EXIT_MS: Record<Mode, number> = { sheet: 240, drawer: 220, modal: 200, pop: 200 };
/** only the top overlay reacts to keys */
const stack: symbol[] = [];
let scrollLocks = 0;

export function Overlay({
  title, onClose, kind = "panel", busy = false, children, footer, hideTitle = false, header, label, subtitle, wide = false,
  closeRef,
}: {
  /** the dialog's name, shown as its heading unless hideTitle or a custom header is given */
  title: string;
  onClose: () => void;
  kind?: Kind;
  /** while true, nothing closes it (a save is running) */
  busy?: boolean;
  children: ReactNode;
  /** sticky glass action bar at the bottom */
  footer?: ReactNode;
  /** no visible title row: the close button floats over the first picture */
  hideTitle?: boolean;
  /** replaces the title row (the chat's own header) */
  header?: ReactNode;
  /** accessible name when it should differ from the visible title */
  label?: string;
  subtitle?: ReactNode;
  wide?: boolean;
  /** lets an outside control (the chat launcher) close it with the animation */
  closeRef?: MutableRefObject<((force?: boolean) => void) | null>;
}) {
  const isWide = useMediaQuery(WIDE);
  const reduced = useMediaQuery(REDUCED_MOTION);
  const mode: Mode = kind === "modal" ? "modal" : !isWide ? "sheet" : kind === "chat" ? "pop" : "drawer";
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState<null | "animate" | "drag">(null);

  // the latest values, for handlers that are set up once
  const live = useRef({ busy, onClose, mode, reduced, closing: false });
  live.current = { ...live.current, busy, onClose, mode, reduced };
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const finish = useCallback((ms: number) => {
    timer.current = window.setTimeout(() => live.current.onClose(), ms);
  }, []);

  /** force: close even while busy (a save just finished and wants to close it) */
  const close = useCallback((force = false) => {
    const l = live.current;
    if ((l.busy && !force) || l.closing) return;
    l.closing = true;
    setClosing("animate");
    finish(l.reduced ? 150 : EXIT_MS[l.mode]);
  }, [finish]);
  const requestClose = useCallback(() => close(false), [close]);
  if (closeRef) closeRef.current = close;

  // focus, focus trap, Escape, scroll lock
  useEffect(() => {
    const id = Symbol("overlay");
    stack.push(id);
    const before = document.activeElement as HTMLElement | null;
    const p = panel.current!;
    if (!p.contains(document.activeElement)) {
      const target = p.querySelector<HTMLElement>("[data-autofocus]") ?? p;
      target.focus({ preventScroll: true });
    }
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return;
      if (e.key === "Escape") { e.preventDefault(); requestClose(); return; }
      if (e.key !== "Tab") return;
      const items = [...p.querySelectorAll<HTMLElement>(FOCUSABLE)]
        .filter((el) => !el.hasAttribute("disabled") && el.tabIndex >= 0 && el.getClientRects().length > 0);
      if (items.length === 0) { e.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === p)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
      else if (!p.contains(active)) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    if (scrollLocks++ === 0) document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      stack.splice(stack.indexOf(id), 1);
      if (--scrollLocks === 0) document.documentElement.style.overflow = "";
      if (before && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [requestClose]);

  // ---- swipe down to dismiss (sheets only) -------------------------------------------------
  const drag = useRef<{ startY: number; dy: number; height: number; samples: { y: number; t: number }[] } | null>(null);

  const dragStart = useCallback((y: number) => {
    const p = panel.current, s = scrim.current;
    if (!p || live.current.closing) return;
    drag.current = { startY: y, dy: 0, height: p.offsetHeight, samples: [{ y, t: performance.now() }] };
    p.style.animation = "none";
    p.style.transition = "none";
    if (s) { s.style.animation = "none"; s.style.transition = "none"; }
  }, []);

  const dragMove = useCallback((y: number) => {
    const d = drag.current, p = panel.current, s = scrim.current;
    if (!d || !p) return;
    let dy = y - d.startY;
    if (dy < 0) dy = -Math.min(8, Math.sqrt(-dy));      // rubber band: never really above its place
    d.dy = dy;
    const t = performance.now();
    d.samples.push({ y, t });
    while (d.samples.length > 2 && t - d.samples[0].t > 100) d.samples.shift();
    p.style.transform = `translateY(${dy}px)`;
    if (s) s.style.opacity = String(1 - Math.max(0, dy) / d.height * 0.7);
  }, []);

  const dragEnd = useCallback(() => {
    const d = drag.current, p = panel.current, s = scrim.current;
    drag.current = null;
    if (!d || !p) return;
    const first = d.samples[0], last = d.samples[d.samples.length - 1];
    const velocity = (last.y - first.y) / Math.max(1, last.t - first.t);   // px per ms, down > 0
    const dismiss = !live.current.busy && d.dy > 0 && (d.dy > d.height * 0.25 || velocity > 0.5);
    if (dismiss) {
      live.current.closing = true;
      setClosing("drag");
      const ms = live.current.reduced ? 150 : EXIT_MS.sheet;
      if (live.current.reduced) {
        p.style.transition = `opacity ${ms}ms linear`;
        p.style.opacity = "0";
      } else {
        p.style.transition = `transform ${ms}ms ease-in`;
        p.style.transform = "translateY(100%)";
      }
      if (s) { s.style.transition = `opacity ${ms}ms ease-in`; s.style.opacity = "0"; }
      finish(ms);
    } else {
      p.style.transition = live.current.reduced ? "none" : "transform 450ms var(--ease-spring)";
      p.style.transform = "";
      if (s) { s.style.transition = "opacity 300ms var(--ease-out)"; s.style.opacity = ""; }
    }
  }, [finish]);

  // handle and header: pointer events (mouse, pen and touch)
  const grabProps = mode !== "sheet" ? {} : {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || (e.target as Element).closest("button, a, input, select, textarea, label")) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStart(e.clientY);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => { if (drag.current) dragMove(e.clientY); },
    onPointerUp: () => dragEnd(),
    onPointerCancel: () => dragEnd(),
  };

  // the content: a pull-down drags the sheet only while it is scrolled to the top;
  // otherwise the content scrolls as usual
  useEffect(() => {
    const b = body.current;
    if (mode !== "sheet" || !b) return;
    let startY = 0, tracking = false, dragging = false;
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) { tracking = false; return; }
      startY = e.touches[0].clientY;
      tracking = b.scrollTop <= 0;
      dragging = false;
    };
    const move = (e: TouchEvent) => {
      if (!tracking) return;
      const y = e.touches[0].clientY;
      if (!dragging) {
        if (y - startY > 6 && b.scrollTop <= 0) { dragging = true; dragStart(startY); }
        else if (y - startY < -6) { tracking = false; return; }
        else return;
      }
      e.preventDefault();
      dragMove(y);
    };
    const end = () => { if (dragging) dragEnd(); tracking = dragging = false; };
    b.addEventListener("touchstart", start, { passive: true });
    b.addEventListener("touchmove", move, { passive: false });
    b.addEventListener("touchend", end);
    b.addEventListener("touchcancel", end);
    return () => {
      b.removeEventListener("touchstart", start);
      b.removeEventListener("touchmove", move);
      b.removeEventListener("touchend", end);
      b.removeEventListener("touchcancel", end);
    };
  }, [mode, dragStart, dragMove, dragEnd]);

  const panelClass = {
    sheet: `overlay-sheet ${kind === "chat" ? "is-full" : ""}`,
    drawer: `overlay-drawer ${wide ? "is-wide" : ""}`,
    modal: "overlay-modal",
    pop: "overlay-pop",
  }[mode];

  const closeButton = (
    <IconButton label={tr("Close")} onClick={requestClose} tooltipSide="bottom"
      className={hideTitle ? `float-close glass-chip ${mode === "sheet" ? "top-8!" : ""}` : "-mr-2"}>
      <X className="size-5" aria-hidden />
    </IconButton>
  );

  return createPortal(
    <CloseContext.Provider value={requestClose}>
      <div className="overlay-root" data-closing={closing ?? undefined}>
        <div ref={scrim} className={`overlay-scrim ${mode === "pop" ? "is-clear" : ""}`} onClick={requestClose} aria-hidden />
        <div ref={panel} role="dialog" aria-modal="true" tabIndex={-1}
          aria-labelledby={label ? undefined : titleId} aria-label={label}
          className={`overlay-panel ${panelClass}`}>
          {mode === "sheet" && (
            <div className="sheet-grab" {...grabProps}><span className="sheet-grabber" aria-hidden /></div>
          )}
          {header ? (
            <div className={mode === "sheet" ? "sheet-drag-zone" : ""} {...grabProps}>
              <h2 id={titleId} className="sr-only">{title}</h2>
              {header}
            </div>
          ) : hideTitle ? (
            <><h2 id={titleId} className="sr-only">{title}</h2>{closeButton}</>
          ) : (
            <div className={`flex shrink-0 items-start gap-4 px-4 pb-4 sm:px-6 ${mode === "sheet" ? "sheet-drag-zone pt-2" : "pt-6"}`} {...grabProps}>
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-xl font-bold leading-tight tracking-[-0.02em] sm:text-2xl">{title}</h2>
                {subtitle && <div className="mt-1 text-sm text-muted">{subtitle}</div>}
              </div>
              {closeButton}
            </div>
          )}
          <div ref={body} className="overlay-body flex flex-col">
            <div className="flex-1">{children}</div>
            {footer && <div className="overlay-footer glass-footer sticky bottom-0 z-[1]">{footer}</div>}
          </div>
        </div>
      </div>
    </CloseContext.Provider>,
    document.body,
  );
}

/** Body padding that lines up with the overlay's title row. */
export const OVERLAY_PAD = "px-4 pb-6 sm:px-6";
