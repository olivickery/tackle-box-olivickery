'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Wand2, Loader2, Check, Undo2 } from 'lucide-react';
import { enhanceImage, originalOfEnhanced } from '../lib/enhance';

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 280;
const SWIPE_CLOSE_PX = 110;
const SWIPE_NEXT_PX = 60;

type Point = { x: number; y: number };
type View = { scale: number; x: number; y: number };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Full-screen image viewer with its own pinch / pan / double-tap zoom.
 * The page viewport stays locked (no global pinch) so the iOS input-zoom fix
 * in layout.tsx is preserved; zoom happens only inside this overlay.
 */
export default function ZoomLightbox({
  images,
  startIndex = 0,
  onClose,
  onSaveEnhanced,
  onRevertEnhanced,
}: {
  /** All of the item's photos; swipe sideways (or use the arrows) to move between them. */
  images: string[];
  startIndex?: number;
  onClose: () => void;
  /** Saves an enhanced copy in place of `src`; resolves once the photo list has been updated. */
  onSaveEnhanced?: (src: string, blob: Blob) => Promise<boolean>;
  /** Swaps an enhanced copy back to its original. */
  onRevertEnhanced?: (src: string) => Promise<boolean>;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const [index, setIndex] = useState(() => clamp(startIndex, 0, Math.max(0, images.length - 1)));
  const current = images[index];
  // Enhance preview: shown in place of the photo until saved or cancelled.
  const [preview, setPreview] = useState<{ url: string; blob: Blob; for: string } | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [busy, setBusy] = useState<null | 'enhancing' | 'saving' | 'reverting'>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const previewing = !!preview && preview.for === current;
  const src = previewing && !showOriginal ? preview.url : current;
  const hasMany = images.length > 1 && !previewing;
  const canEdit = !!onSaveEnhanced;
  const isEnhanced = !!originalOfEnhanced(current);
  // Already-enhanced photos show just a wand icon; tapping it reveals Enhance / Revert.
  const [toolsOpen, setToolsOpen] = useState(false);
  useEffect(() => { setToolsOpen(false); }, [current]);

  // Drop a preview (and free its memory) when it's no longer needed.
  const clearPreview = useCallback(() => {
    setPreview((p) => { if (p) URL.revokeObjectURL(p.url); return null; });
    setShowOriginal(false);
  }, []);
  useEffect(() => () => { setPreview((p) => { if (p) URL.revokeObjectURL(p.url); return null; }); }, []);

  const runEnhance = async () => {
    setBusy('enhancing');
    setEditError(null);
    try {
      const blob = await enhanceImage(current);
      setPreview((p) => { if (p) URL.revokeObjectURL(p.url); return { url: URL.createObjectURL(blob), blob, for: current }; });
      setShowOriginal(false);
    } catch (err) {
      console.error('Enhance failed:', err);
      setEditError("Couldn't enhance this photo. Please try again.");
    }
    setBusy(null);
  };

  const saveEnhanced = async () => {
    if (!preview || !onSaveEnhanced) return;
    setBusy('saving');
    setEditError(null);
    const ok = await onSaveEnhanced(current, preview.blob);
    setBusy(null);
    if (ok) clearPreview(); else setEditError("Couldn't save the enhanced photo. Please try again.");
  };

  const revert = async () => {
    if (!onRevertEnhanced) return;
    setBusy('reverting');
    setEditError(null);
    const ok = await onRevertEnhanced(current);
    setBusy(null);
    if (!ok) setEditError("Couldn't restore the original. Please try again.");
  };
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 });
  const [animate, setAnimate] = useState(false);
  const [dragDown, setDragDown] = useState(0);
  const [dragX, setDragX] = useState(0);

  /** Show photo `i`, unzoomed. `fromX` starts it offset so it slides into place. */
  const go = useCallback((i: number, fromX = 0) => {
    if (i < 0 || i >= images.length) return;
    setAnimate(false);
    setIndex(i);
    setView({ scale: 1, x: 0, y: 0 });
    setDragX(fromX);
    if (fromX) requestAnimationFrame(() => requestAnimationFrame(() => { setAnimate(true); setDragX(0); }));
  }, [images.length]);

  // Gesture bookkeeping lives in refs so pointer handlers never read stale state.
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{
    startView: View;
    startPoint: Point; // single-finger start, or pinch midpoint
    startDist: number; // pinch only
    moved: boolean;
    axis: 'x' | 'y' | null; // unzoomed single-finger drag: sideways = next photo, down = close
  } | null>(null);
  const lastTap = useRef<{ t: number; p: Point } | null>(null);

  /** Pointer position relative to the centre of the container. */
  const toLocal = (clientX: number, clientY: number): Point => {
    const r = containerRef.current!.getBoundingClientRect();
    return { x: clientX - (r.left + r.width / 2), y: clientY - (r.top + r.height / 2) };
  };

  /** Keep the zoomed image covering the viewport instead of drifting off it. */
  const clampView = useCallback((v: View): View => {
    const img = imgRef.current;
    const box = containerRef.current;
    if (!img || !box) return v;
    const maxX = Math.max(0, (img.offsetWidth * v.scale - box.clientWidth) / 2);
    const maxY = Math.max(0, (img.offsetHeight * v.scale - box.clientHeight) / 2);
    return { scale: v.scale, x: clamp(v.x, -maxX, maxX), y: clamp(v.y, -maxY, maxY) };
  }, []);

  /** Zoom to `scale` keeping the image point under `anchor` fixed on screen. */
  const zoomAt = useCallback(
    (from: View, scale: number, anchorStart: Point, anchorNow: Point = anchorStart): View => {
      const s = clamp(scale, MIN_SCALE, MAX_SCALE);
      const qx = (anchorStart.x - from.x) / from.scale;
      const qy = (anchorStart.y - from.y) / from.scale;
      return clampView({ scale: s, x: anchorNow.x - qx * s, y: anchorNow.y - qy * s });
    },
    [clampView]
  );

  const reset = () => {
    setAnimate(true);
    setView({ scale: 1, x: 0, y: 0 });
  };

  // Escape to close, arrows to change photo, lock background scroll while open.
  const indexRef = useRef(index);
  useEffect(() => { indexRef.current = index; }, [index]);
  const previewingRef = useRef(false);
  useEffect(() => { previewingRef.current = previewing; }, [previewing]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (previewingRef.current) return;
      else if (e.key === 'ArrowRight') go(indexRef.current + 1, 80);
      else if (e.key === 'ArrowLeft') go(indexRef.current - 1, -80);
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose, go]);

  // Trackpad pinch / ctrl+wheel / mouse wheel zoom on desktop (needs non-passive listener).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setAnimate(false);
      const p = toLocal(e.clientX, e.clientY);
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002));
      setView((v) => zoomAt(v, v.scale * factor, p));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const beginGesture = () => {
    const pts = [...pointers.current.values()];
    const v = viewRef.current;
    gesture.current =
      pts.length >= 2
        ? { startView: v, startPoint: mid(pts[0], pts[1]), startDist: dist(pts[0], pts[1]), moved: true, axis: null }
        : { startView: v, startPoint: pts[0], startDist: 0, moved: false, axis: null };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    try {
      containerRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Capture is a nicety (keeps drags alive outside the element); never let it block the gesture.
    }
    pointers.current.set(e.pointerId, toLocal(e.clientX, e.clientY));
    setAnimate(false);
    beginGesture();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, toLocal(e.clientX, e.clientY));
    const pts = [...pointers.current.values()];
    const g = gesture.current;

    if (pts.length >= 2 && g.startDist > 0) {
      const m = mid(pts[0], pts[1]);
      setView(zoomAt(g.startView, g.startView.scale * (dist(pts[0], pts[1]) / g.startDist), g.startPoint, m));
      return;
    }

    const dx = pts[0].x - g.startPoint.x;
    const dy = pts[0].y - g.startPoint.y;
    if (Math.hypot(dx, dy) > 6) g.moved = true;

    if (g.startView.scale > 1.01) {
      setView(clampView({ ...g.startView, x: g.startView.x + dx, y: g.startView.y + dy }));
    } else {
      // Not zoomed: sideways drag previews the next / previous photo, a downward drag previews close.
      if (!g.axis && Math.hypot(dx, dy) > 8) g.axis = hasMany && Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (g.axis === 'x') {
        const atEnd = (dx < 0 && index === images.length - 1) || (dx > 0 && index === 0);
        setDragX(atEnd ? dx / 3 : dx);
      } else if (g.axis === 'y') {
        setDragDown(Math.max(0, dy));
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = pointers.current.get(e.pointerId)!;
    pointers.current.delete(e.pointerId);
    const g = gesture.current;

    if (pointers.current.size > 0) {
      // One finger lifted mid-pinch: continue as a pan from here.
      beginGesture();
      return;
    }
    gesture.current = null;

    if (dragX !== 0) {
      const w = containerRef.current?.clientWidth || 400;
      if (dragX < -SWIPE_NEXT_PX && index < images.length - 1) go(index + 1, w * 0.35);
      else if (dragX > SWIPE_NEXT_PX && index > 0) go(index - 1, -w * 0.35);
      else { setAnimate(true); setDragX(0); }
      return;
    }
    if (dragDown > SWIPE_CLOSE_PX) {
      onClose();
      return;
    }
    if (dragDown > 0) {
      setAnimate(true);
      setDragDown(0);
    }

    if (viewRef.current.scale < 1.02 && viewRef.current.scale !== 1) reset();

    // Tap handling: double-tap toggles zoom; single tap on backdrop closes.
    if (g && !g.moved) {
      const now = Date.now();
      const prev = lastTap.current;
      if (prev && now - prev.t < DOUBLE_TAP_MS && dist(prev.p, p) < 30) {
        lastTap.current = null;
        setAnimate(true);
        setView((v) => (v.scale > 1.01 ? { scale: 1, x: 0, y: 0 } : zoomAt(v, DOUBLE_TAP_SCALE, p)));
        return;
      }
      lastTap.current = { t: now, p };
      const onImage = (e.target as HTMLElement) === imgRef.current;
      if (!onImage && viewRef.current.scale <= 1.01) {
        const tapAt = now;
        setTimeout(() => {
          // Only close if this tap wasn't the first half of a double-tap.
          if (lastTap.current?.t === tapAt) onClose();
        }, DOUBLE_TAP_MS);
      }
    }
  };

  const backdropOpacity = Math.max(0.35, 0.92 - dragDown / 400);

  return (
    <div
      ref={containerRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden select-none"
      style={{ touchAction: 'none', backgroundColor: `rgb(11 11 11 / ${backdropOpacity})` }}
    >
      <button
        onClick={onClose}
        className="t-close absolute top-[calc(0.75rem+env(safe-area-inset-top))] right-3 z-50 !bg-white"
        title="Close"
        aria-label="Close"
      >
        <X />
      </button>

      {hasMany && (
        <>
          <div className="absolute top-[calc(1.25rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 px-3 py-1 rounded-xl bg-white text-[#0b0b0b] text-[15px] font-semibold pointer-events-none z-50" aria-live="polite">
            {index + 1} / {images.length}
          </div>
          {index > 0 && (
            <button onClick={() => go(index - 1, -80)} className="t-close max-sm:hidden absolute left-4 top-1/2 -translate-y-1/2 z-50 !bg-white" aria-label="Previous photo">
              <ChevronLeft />
            </button>
          )}
          {index < images.length - 1 && (
            <button onClick={() => go(index + 1, 80)} className="t-close max-sm:hidden absolute right-4 top-1/2 -translate-y-1/2 z-50 !bg-white" aria-label="Next photo">
              <ChevronRight />
            </button>
          )}
        </>
      )}

      <img
        key={src}
        ref={imgRef}
        src={src}
        alt={hasMany ? `Photo ${index + 1} of ${images.length}` : 'Zoomed photo'}
        draggable={false}
        className="max-w-[calc(100vw-1.25rem)] max-h-[90vh] object-contain rounded-[21px] will-change-transform"
        style={{
          transform: `translate3d(${view.x + dragX}px, ${view.y + dragDown}px, 0) scale(${view.scale})`,
          transition: animate ? 'transform 220ms ease-out' : 'none',
          cursor: view.scale > 1.01 ? 'grab' : 'zoom-in',
        }}
        onTransitionEnd={() => setAnimate(false)}
      />

      {canEdit && (
        <div className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 w-[calc(100%-1.25rem)] max-w-sm">
          {editError && <p role="alert" className="t-msg text-[#0b0b0b]">{editError}</p>}
          {previewing ? (
            <div className="flex items-center gap-1 p-1.5 rounded-[22px] bg-white text-[#0b0b0b]">
              <button onClick={() => setShowOriginal((o) => !o)} aria-pressed={showOriginal} className="t-btn3 px-3.5">
                {showOriginal ? 'Showing original' : 'Compare'}
              </button>
              <button onClick={clearPreview} disabled={!!busy} className="t-btn3 px-3.5">Cancel</button>
              <button onClick={saveEnhanced} disabled={!!busy} className="t-btn min-h-[46px]">
                {busy === 'saving' ? <Loader2 className="animate-spin" /> : <Check />} Save
              </button>
            </div>
          ) : isEnhanced && !toolsOpen && !busy ? (
            <button
              onClick={() => setToolsOpen(true)}
              aria-label="Photo tools: enhance again or revert"
              title="Enhanced photo: tap for Enhance or Revert"
              className="t-close !bg-white"
            >
              <Wand2 />
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button onClick={runEnhance} disabled={!!busy} className="t-btn3">
                {busy === 'enhancing' ? <Loader2 className="animate-spin" /> : <Wand2 />} Enhance
              </button>
              {isEnhanced && onRevertEnhanced && (
                <button onClick={revert} disabled={!!busy} className="t-btn3">
                  {busy === 'reverting' ? <Loader2 className="animate-spin" /> : <Undo2 />} Revert
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Warm the neighbouring photos so a swipe doesn't flash empty. */}
      {[index - 1, index + 1].filter((i) => i >= 0 && i < images.length).map((i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={`pre-${images[i]}`} src={images[i]} alt="" aria-hidden="true" className="hidden" />
      ))}

      {view.scale > 1.01 && (
        <div className={`absolute ${canEdit ? 'bottom-24' : 'bottom-6'} left-1/2 -translate-x-1/2 px-3 py-1 rounded-xl bg-white text-[#0b0b0b] text-sm font-semibold pointer-events-none`}>
          {view.scale.toFixed(1)}×
        </div>
      )}
    </div>
  );
}
