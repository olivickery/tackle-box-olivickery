'use client';

import React, { useMemo, useState } from 'react';
import { Check, Package, Plus, Search } from 'lucide-react';
import type { PackEntry } from './PackChecklist';
import CloseButton from './CloseButton';

export interface PickerItem extends PackEntry {
  type: string;
}

interface Props {
  items: PickerItem[];
  /** Gear ids already on the pack list (shown ticked and locked). */
  onListIds: Set<string>;
  onAdd: (ids: string[]) => void;
  onClose: () => void;
}

/** Full-screen sheet for ticking gear from the user's tackle box to add to a pack list. */
export default function InventoryPicker({ items, onListIds, onAdd, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  const types = useMemo(() => Array.from(new Set(items.map(i => i.type).filter(Boolean))).sort(), [items]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(i => {
      if (typeFilter && i.type !== typeFilter) return false;
      if (!q) return true;
      return `${i.brand} ${i.name} ${i.detail}`.toLowerCase().includes(q);
    });
  }, [items, query, typeFilter]);

  const toggle = (id: string) => {
    if (onListIds.has(id)) return;
    setSelected(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  return (
    <div className="fixed inset-0 z-[65] bg-white flex justify-center" role="dialog" aria-modal="true" aria-label="Add gear from your tackle box">
      <div className="w-full max-w-[780px] h-full flex flex-col">
        {/* Header, search, type chips */}
        <div className="px-2.5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2 space-y-3 shrink-0">
          <div className="flex items-start justify-between gap-3 px-2">
            <h2 className="t-h1 pt-1 max-sm:text-[26px]">Add from your tackle box</h2>
            <CloseButton onClick={onClose} />
          </div>
          <div className="t-find !max-w-none">
            <Search />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your gear…"
              aria-label="Search your gear"
            />
          </div>
          {types.length > 1 && (
            <div className="-mx-2.5 px-2.5 py-1 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {[null, ...types].map(t => (
                <button key={t ?? 'all'} onClick={() => setTypeFilter(t)} aria-pressed={typeFilter === t} className="t-chip on-page shrink-0 whitespace-nowrap">
                  {t ?? 'All'}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrolling list */}
        <div className="flex-1 overflow-y-auto px-2.5 pb-3">
          {visible.length === 0 ? (
            <p className="t-empty">{items.length === 0 ? 'Your tackle box is empty.' : 'No gear matches.'}</p>
          ) : (
            <ul className="t-box t-ck">
              {visible.map(item => {
                const onList = onListIds.has(item.id);
                const isSelected = onList || selected.includes(item.id);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => toggle(item.id)}
                      disabled={onList}
                      aria-pressed={isSelected}
                      className="t-ckrow"
                    >
                      <span className="t-th">
                        {item.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.image} alt="" loading="lazy" />
                        ) : (
                          <span className="t-blank"><Package /></span>
                        )}
                      </span>
                      <span className="min-w-0">
                        {item.brand && <span className="block">{item.brand}</span>}
                        <span className="t-name block">{item.name}</span>
                        {item.detail && <span className="block t-mute text-[15px]">{item.detail}</span>}
                        {onList && <span className="t-tag black mt-1">On list</span>}
                      </span>
                      <span className="t-tick"><Check /></span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-2.5 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] flex gap-2 bg-white">
          <button onClick={onClose} className="t-btn3 !bg-[#eff0ef]">Cancel</button>
          <button onClick={() => onAdd(selected)} disabled={selected.length === 0} className="t-btn flex-1">
            {selected.length > 0 && <Plus />}
            {selected.length === 0 ? 'Tick items to add' : `Add ${selected.length} ${selected.length === 1 ? 'item' : 'items'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
