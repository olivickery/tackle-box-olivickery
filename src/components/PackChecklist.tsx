'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bookmark, Check, Loader2, Package, Trash2 } from 'lucide-react';
import InventoryPicker, { type PickerItem } from './InventoryPicker';
import { AmazonLink, AmazonDisclosure } from './AmazonLink';
import SectionHeader from './SectionHeader';

export interface PackEntry {
  id: string;
  brand: string;
  name: string;
  detail: string;
  image?: string;
  reason?: string;
  /** Added by the user rather than picked by the trip planner. */
  custom?: boolean;
  /** Set when a user-added item is gear from their tackle box. */
  gearId?: string;
}

export type GapStatus = 'pending' | 'on-list' | 'bought' | 'removed';

export interface PackGap {
  item: string;
  type: string;
  reason: string;
  status: GapStatus;
}

/** Small status label for a gap item; renders nothing until it's been added. */
export function GapStatusTag({ status }: { status: GapStatus }) {
  if (status === 'pending') return null;
  const label = { 'on-list': 'On restock list', bought: 'Bought', removed: 'Removed' }[status];
  return <span className={`t-tag ${status === 'removed' ? 'black' : ''}`}>{label}</span>;
}

/** "Re-add" button shown next to a gap that was removed from the restock list. */
export function ReAddGapButton({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} className="t-btn2 shrink-0 px-3.5 text-[15px]">
      {busy ? 'Adding…' : 'Re-add'}
    </button>
  );
}

/** Gear the plan suggests that isn't in the tackle box, each with its restock status and an Amazon link. */
export function GapList({ gaps, onReAdd, reAddingGap }: { gaps: PackGap[]; onReAdd: (item: string) => void; reAddingGap: string | null }) {
  return (
    <ul className="t-box t-gaps">
      {gaps.map((gap, idx) => (
        <li key={idx}>
          <div className="min-w-0">
            <p className={`t-name ${gap.status === 'removed' ? 'line-through' : ''}`}>{gap.item}</p>
            {gap.status === 'removed' && <p className="t-mute text-[15px]">Removed from restock list</p>}
            {gap.reason && <p>{gap.reason}</p>}
          </div>
          <div className="flex flex-col items-end shrink-0 pt-0.5">
            {gap.status === 'removed'
              ? <ReAddGapButton onClick={() => onReAdd(gap.item)} busy={reAddingGap === gap.item} />
              : <GapStatusTag status={gap.status} />}
            <AmazonLink name={gap.item} compact />
          </div>
        </li>
      ))}
    </ul>
  );
}

const SWIPE_REMOVE_PX = 90;

/**
 * Row that can be swiped left to remove it. Vertical scrolling still works
 * (touch-action: pan-y); a swipe never counts as a tap. On wider screens a
 * trash button appears on hover instead.
 */
function SwipeRow({ onRemove, label, children }: { onRemove: () => void; label: string; children: React.ReactNode }) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const isHorizontal = useRef(false);
  const suppressClick = useRef(false);
  const dxRef = useRef(0);

  const reset = () => {
    start.current = null;
    isHorizontal.current = false;
    setDragging(false);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY };
    isHorizontal.current = false;
    suppressClick.current = false;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    const ddx = e.clientX - start.current.x;
    const ddy = e.clientY - start.current.y;
    if (!isHorizontal.current) {
      if (Math.abs(ddy) > 10 && Math.abs(ddy) > Math.abs(ddx)) { start.current = null; return; }
      if (Math.abs(ddx) < 8 || Math.abs(ddx) < Math.abs(ddy)) return;
      isHorizontal.current = true;
      setDragging(true);
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointers */ }
    }
    suppressClick.current = true;
    dxRef.current = Math.min(0, ddx);
    setDx(dxRef.current);
  };

  const onPointerUp = () => {
    if (isHorizontal.current) {
      if (dxRef.current <= -SWIPE_REMOVE_PX) {
        setDx(-500);
        window.setTimeout(onRemove, 160);
      } else {
        setDx(0);
      }
      dxRef.current = 0;
    }
    reset();
  };

  const reveal = Math.min(1, -dx / SWIPE_REMOVE_PX);

  return (
    <li className="relative rounded-[20px] overflow-hidden group">
      {/* Revealed behind the row while swiping */}
      <div
        className="absolute inset-0 flex items-center justify-end gap-2 pr-5 rounded-[20px] bg-[#0b0b0b] text-white font-semibold"
        style={{ opacity: reveal }}
        aria-hidden="true"
      >
        <Trash2 className="w-5 h-5" /> Remove
      </div>
      <div
        className="relative flex items-stretch"
        style={{
          transform: `translateX(${dx}px)`,
          transition: dragging ? 'none' : 'transform 160ms ease-out',
          touchAction: 'pan-y',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={(e) => {
          if (suppressClick.current) {
            e.preventDefault();
            e.stopPropagation();
            suppressClick.current = false;
          }
        }}
      >
        {children}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${label} from this list`}
          title="Remove from this list"
          className="absolute right-[68px] top-1/2 -translate-y-1/2 w-11 h-11 grid place-items-center rounded-[14px] bg-white max-sm:sr-only sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
        >
          <Trash2 className="w-[18px] h-[18px]" />
        </button>
      </div>
    </li>
  );
}

interface Props {
  /** Heading; defaults to "Pack checklist". */
  title?: string;
  tripLabel: string;
  /** The trip plan's tactics (AI summary), shown above the list. */
  tactics?: string;
  entries: PackEntry[];
  gaps: PackGap[];
  checked: Set<string>;
  onToggle: (id: string) => void;
  onReset: () => void;
  onAddGaps: () => void;
  isAddingGaps: boolean;
  onReAddGap: (item: string) => void;
  reAddingGap: string | null;
  onRemoveEntry: (entry: PackEntry) => void;
  onRestoreEntry: (entry: PackEntry) => void;
  /** Tackle-box items removed from this list (restorable). */
  hiddenCount: number;
  onRestoreHidden: () => void;
  onAddCustom: (name: string) => void;
  /** Everything in the tackle box, for the add-gear picker. */
  inventory: PickerItem[];
  onAddFromInventory: (gearIds: string[]) => void;
  /** Offer "Save pack list" (planner only; saved lists don't need it). */
  save?: {
    saved: boolean;
    saving: boolean;
    defaultTitle: string;
    onSave: (title: string, tripDate: string) => void;
  };
  onClose: () => void;
}

/** Thumb-friendly packing checklist built from a trip plan; rendered as an app section page. */
export default function PackChecklist({
  title = 'Pack checklist', tripLabel, tactics, entries, gaps, checked, onToggle, onReset, onAddGaps, isAddingGaps,
  onReAddGap, reAddingGap, onRemoveEntry, onRestoreEntry, hiddenCount, onRestoreHidden, onAddCustom, inventory, onAddFromInventory, save, onClose,
}: Props) {
  const [isSaveFormOpen, setIsSaveFormOpen] = useState(false);
  const [saveTitle, setSaveTitle] = useState('');
  const [saveDate, setSaveDate] = useState('');
  const [customName, setCustomName] = useState('');
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [lastRemoved, setLastRemoved] = useState<PackEntry | null>(null);

  useEffect(() => {
    if (!lastRemoved) return;
    const t = setTimeout(() => setLastRemoved(null), 5000);
    return () => clearTimeout(t);
  }, [lastRemoved]);

  const gearEntries = entries.filter(e => !e.custom);
  const customEntries = entries.filter(e => e.custom);
  const packed = entries.filter(e => checked.has(e.id)).length;
  const total = entries.length;
  const pct = total ? Math.round((packed / total) * 100) : 0;
  const allPacked = total > 0 && packed === total;
  const gapsToAdd = gaps.filter(g => g.status === 'pending').length;

  const remove = (entry: PackEntry) => {
    onRemoveEntry(entry);
    setLastRemoved(entry);
  };

  const submitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customName.trim();
    if (!name) return;
    onAddCustom(name);
    setCustomName('');
  };

  const renderEntry = (entry: PackEntry) => {
    const isChecked = checked.has(entry.id);
    // Things typed in by hand have no photo; gear from the tackle box always gets one (or the stand-in).
    const isGear = !entry.custom || !!entry.gearId;
    return (
      <SwipeRow key={entry.id} label={entry.name} onRemove={() => remove(entry)}>
        <button
          type="button"
          onClick={() => onToggle(entry.id)}
          aria-pressed={isChecked}
          className={`t-ckrow select-none ${isGear ? '' : 'own'}`}
        >
          {isGear && (
            <span className="t-th">
              {entry.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={entry.image} alt="" draggable={false} />
              ) : (
                <span className="t-blank"><Package /></span>
              )}
            </span>
          )}
          <span className="min-w-0 sm:group-hover:pr-14">
            {entry.brand && <span className="block">{entry.brand}</span>}
            <span className="t-name block">{entry.name}</span>
            {entry.detail && <span className="block t-mute text-[15px]">{entry.detail}</span>}
            {entry.reason && !isChecked && <span className="block text-[15px]">{entry.reason}</span>}
          </span>
          <span className="t-tick"><Check /></span>
        </button>
      </SwipeRow>
    );
  };

  return (
    <section aria-label={title}>
      <SectionHeader title={title} subtitle={tripLabel} onClose={onClose} closeLabel="Close checklist" />

      {/* Progress */}
      <div className="px-2 pb-6">
        <div className="t-pb h-[22px] rounded-[11px]" role="progressbar" aria-label="Packed" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${pct}%` }} />
        </div>
        <p className="t-name text-[18px] mt-2">{allPacked ? 'All packed. Tight lines!' : `${packed} of ${total} packed`}</p>
      </div>

      {/* Tactics from the trip plan */}
      {tactics && (
        <div className="t-box !px-[18px] !pt-[18px] !pb-5">
          <h2 className="t-h3">Tactics</h2>
          <p className="mt-2 text-[17px] leading-[1.45]">{tactics}</p>
        </div>
      )}

      {/* Gear to pack */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-2 pt-[30px] pb-2.5">
        <h2 className="t-h3 whitespace-nowrap">From your tackle box</h2>
        {gearEntries.length > 0 && <span className="t-fine sm:hidden shrink-0">Swipe left to remove</span>}
      </div>
      {gearEntries.length === 0 ? (
        <p className="px-2">No tackle box gear on this list.</p>
      ) : (
        <ul className="t-box t-ck">{gearEntries.map(renderEntry)}</ul>
      )}
      {hiddenCount > 0 && (
        <button onClick={onRestoreHidden} className="t-lnk mx-2">
          Restore {hiddenCount} removed {hiddenCount === 1 ? 'item' : 'items'}
        </button>
      )}

      {/* Added by the user */}
      <h2 className="t-h3 px-2 pt-[30px] pb-2.5">Added by you</h2>
      {customEntries.length > 0 && <ul className="t-box t-ck mb-[18px]">{customEntries.map(renderEntry)}</ul>}
      <button type="button" onClick={() => setIsPickerOpen(true)} className="t-btn w-full">Add from your tackle box</button>
      <form onSubmit={submitCustom} className="flex gap-2 mt-2.5">
        <input
          type="text"
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
          placeholder="Other: sunscreen, bait…"
          maxLength={60}
          aria-label="Add something that isn't in your tackle box"
          className="t-in on-page"
        />
        <button type="submit" disabled={!customName.trim()} className="t-btn2 shrink-0">Add</button>
      </form>

      {/* Gaps */}
      {gaps.length > 0 && (
        <>
          <h2 className="t-h3 px-2 pt-[30px] pb-2.5">Not in your tackle box</h2>
          <GapList gaps={gaps} onReAdd={onReAddGap} reAddingGap={reAddingGap} />
          {gapsToAdd > 0 && (
            <button onClick={onAddGaps} disabled={isAddingGaps} className="t-btn2 w-full mt-3">
              {isAddingGaps ? 'Adding…' : `Add ${gapsToAdd === 1 ? 'missing item' : `${gapsToAdd} missing items`} to restock list`}
            </button>
          )}
          <AmazonDisclosure className="mt-3 px-2" />
        </>
      )}

      {/* Save as a named pack list (planner only) */}
      {save && (
        <div className="pt-6">
          {save.saved ? (
            <SavedNote />
          ) : isSaveFormOpen ? (
            <div className="t-box grid gap-3.5 !pt-4">
              <label className="t-field">
                <span>Name this pack list</span>
                <input id="pack-title" type="text" value={saveTitle} onChange={(e) => setSaveTitle(e.target.value)} maxLength={80} className="t-in" />
              </label>
              <label className="t-field">
                <span>Trip date (optional)</span>
                <input id="pack-date" type="date" value={saveDate} onChange={(e) => setSaveDate(e.target.value)} className="t-in" />
              </label>
              <div className="flex gap-2">
                <button onClick={() => setIsSaveFormOpen(false)} className="t-btn3">Cancel</button>
                <button onClick={() => save.onSave(saveTitle.trim() || save.defaultTitle, saveDate)} disabled={save.saving} className="t-btn flex-1">
                  {save.saving && <Loader2 className="animate-spin" />} Save pack list
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => { setSaveTitle(save.defaultTitle); setSaveDate(''); setIsSaveFormOpen(true); }}
              className="t-btn w-full"
            >
              <Bookmark /> Save pack list
            </button>
          )}
        </div>
      )}

      <button onClick={onReset} disabled={packed === 0} className="t-lnk mx-2 mt-3 disabled:no-underline disabled:text-[#5a5a5a]">
        Uncheck everything
      </button>

      {isPickerOpen && (
        <InventoryPicker
          items={inventory}
          onListIds={new Set(entries.map(e => e.gearId ?? (e.custom ? '' : e.id)).filter(Boolean))}
          onAdd={(ids) => { onAddFromInventory(ids); setIsPickerOpen(false); }}
          onClose={() => setIsPickerOpen(false)}
        />
      )}

      {/* Undo after a removal */}
      {lastRemoved && (
        <div className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] sm:bottom-6 inset-x-2.5 z-[61] flex justify-center pointer-events-none" role="status" aria-live="polite">
          <div className="t-toast pointer-events-auto">
            <span className="flex-1 min-w-0 line-clamp-2">Removed {lastRemoved.name}</span>
            <button onClick={() => { onRestoreEntry(lastRemoved); setLastRemoved(null); }} className="t-btn min-h-[46px] shrink-0">Undo</button>
          </div>
        </div>
      )}
    </section>
  );
}

/** "Saved to your pack lists" line with a link to them. */
export function SavedNote() {
  return (
    <p className="flex items-center gap-2 px-2">
      <Check className="w-[18px] h-[18px] shrink-0" /> Saved to your pack lists <Link href="/packs" className="t-lnk">View</Link>
    </p>
  );
}
