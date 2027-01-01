'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Plus, Loader2, Star, AlertTriangle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  type GearItem, type PackList,
  formatPackRow, buildPackEntries, applyInventoryAdds, normalizePlan,
} from '../lib/gear';
import CloseButton from './CloseButton';

function formatTripDate(d: string | null) {
  if (!d) return '';
  return new Date(`${d}T00:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
}

/**
 * "Add to pack list" from a gear item's details sheet: tick the item onto (or
 * off) any saved pack list, or start a new list with it.
 */
export default function AddToPackSheet({
  item,
  items,
  userId,
  onClose,
}: {
  item: GearItem;
  items: GearItem[];
  userId: string;
  onClose: () => void;
}) {
  const [packs, setPacks] = useState<PackList[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    let cancelled = false;
    supabase.from('pack_lists').select('*').order('created_at', { ascending: false }).then(({ data, error }) => {
      if (cancelled) return;
      if (error) { setLoadError(error.message); setPacks([]); return; }
      const rows = (data || []).map(formatPackRow);
      // Favourites first, then most recent.
      rows.sort((a, b) => Number(b.is_favorite) - Number(a.is_favorite));
      setPacks(rows);
    });
    return () => { cancelled = true; };
  }, []);

  const isOnList = (p: PackList) =>
    buildPackEntries(p.plan, items, { hidden: p.hidden_items, custom: p.custom_items }).some((e) => e.id === item.id);

  const toggle = async (p: PackList) => {
    if (busyId) return;
    setBusyId(p.id);
    let changes: Pick<PackList, 'hidden_items' | 'custom_items'>;
    if (isOnList(p)) {
      // Take it off: drop it from the user's own items, or hide the plan's pick.
      const inCustom = p.custom_items.some((c) => c.id === item.id);
      changes = inCustom
        ? { hidden_items: p.hidden_items, custom_items: p.custom_items.filter((c) => c.id !== item.id) }
        : { hidden_items: [...p.hidden_items, item.id], custom_items: p.custom_items };
    } else {
      const next = applyInventoryAdds(p.plan, items, p.hidden_items, p.custom_items, [item.id]);
      changes = { hidden_items: next.hidden, custom_items: next.custom };
    }
    const { error } = await supabase.from('pack_lists').update(changes).eq('id', p.id);
    if (error) {
      alert(`Couldn't update that pack list: ${error.message}`);
    } else {
      setPacks((prev) => prev?.map((x) => (x.id === p.id ? { ...x, ...changes } : x)) ?? prev);
    }
    setBusyId(null);
  };

  const createList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    const title = newTitle.trim() || `${item.name} trip`;
    const { data, error } = await supabase.from('pack_lists').insert({
      user_id: userId,
      title,
      species: item.species || [],
      plan: normalizePlan({}),
      custom_items: [{ id: item.id, name: item.name, gearId: item.id }],
    }).select().single();
    setCreating(false);
    if (error || !data) {
      alert(`Couldn't create the pack list: ${error?.message ?? 'unknown error'}`);
      return;
    }
    setPacks((prev) => [formatPackRow(data), ...(prev || [])]);
    setNewTitle('');
  };

  const label = `${item.brand ? `${item.brand} ` : ''}${item.name}`;

  return (
    <div className="t-scrim z-[60]" onClick={onClose}>
      <div className="t-mid max-sm:items-end">
        <div role="dialog" aria-modal="true" aria-labelledby="add-to-pack-title" onClick={(e) => e.stopPropagation()} className="t-pop">
          <div className="t-pophead">
            <div>
              <p>Add to pack list</p>
              <h2 id="add-to-pack-title" className="t-h2 mt-1">{label}</h2>
            </div>
            <CloseButton onClick={onClose} />
          </div>

          {packs === null ? (
            <div className="flex justify-center py-8"><Loader2 className="w-7 h-7 animate-spin" aria-label="Loading your pack lists" /></div>
          ) : (
            <div className="grid gap-2">
              {loadError && (
                <div role="alert" className="t-msg"><AlertTriangle /><span>Couldn&apos;t load your pack lists: {loadError}</span></div>
              )}
              {packs.length === 0 && !loadError && (
                <p className="px-2.5 pb-2">You don&apos;t have any pack lists yet. Start one below.</p>
              )}
              {packs.map((p) => {
                const on = isOnList(p);
                const busy = busyId === p.id;
                const date = formatTripDate(p.trip_date);
                return (
                  <button
                    key={p.id}
                    onClick={() => toggle(p)}
                    disabled={!!busyId}
                    aria-pressed={on}
                    className="t-row w-full flex items-center gap-3 py-2 pl-4 pr-2 min-h-[68px] text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        {p.is_favorite && <Star className="w-4 h-4 fill-current shrink-0" aria-label="Favourite" />}
                        <span className="t-name line-clamp-2">{p.title}</span>
                      </span>
                      {(date || p.location) && (
                        <span className="block t-mute text-[15px] truncate">{[date, p.location].filter(Boolean).join(', ')}</span>
                      )}
                    </span>
                    <span className={`shrink-0 inline-flex items-center gap-1.5 font-semibold px-3.5 min-h-[46px] rounded-2xl ${on ? 'bg-[#3dff50]' : 'bg-[#eff0ef]'}`}>
                      {busy ? <Loader2 className="w-[18px] h-[18px] animate-spin" /> : on ? <Check className="w-[18px] h-[18px]" /> : <Plus className="w-[18px] h-[18px]" />}
                      {on ? 'Added' : 'Add'}
                    </span>
                  </button>
                );
              })}

              <form onSubmit={createList} className="pt-2">
                <label htmlFor="new-pack-name" className="block px-2.5 pb-1.5 text-[15px] font-medium">Or start a new pack list with this item</label>
                <div className="flex gap-2">
                  <input
                    id="new-pack-name"
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder={`${item.name} trip`}
                    aria-label="New pack list name"
                    maxLength={80}
                    className="t-in"
                  />
                  <button type="submit" disabled={creating} className="t-btn shrink-0">
                    {creating ? <Loader2 className="animate-spin" /> : <Plus />}
                    New
                  </button>
                </div>
              </form>

              <p className="text-center">
                <Link href="/packs" className="t-lnk">Open my pack lists</Link>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
