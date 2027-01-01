'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Loader2, Package, Star } from 'lucide-react';
import PackChecklist, { type PackEntry } from './PackChecklist';
import SectionHeader from './SectionHeader';
import { supabase } from '../lib/supabase';
import {
  type GearItem, type PackList,
  formatPackRow, buildPackEntries, buildPackGaps, addGapsToRestock, countHiddenGear, newCustomItem,
  inventoryPickerItems, applyInventoryAdds,
} from '../lib/gear';
import CloseButton from './CloseButton';

type SortKey = 'trip-date' | 'newest' | 'name' | 'species' | 'location';

const SORT_LABELS: Record<SortKey, string> = {
  'trip-date': 'Trip date',
  newest: 'Recently saved',
  name: 'Name (A–Z)',
  species: 'Species',
  location: 'Location',
};

function formatTripDate(d: string | null): string {
  if (!d) return '';
  const date = new Date(`${d}T00:00:00`);
  return date.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * "My pack lists" section (/packs) and a saved list's checklist (/packs/<id>).
 * Gear comes from the app shell, so restock changes made here show everywhere.
 */
export default function PackListsSection({
  session,
  items,
  setItems,
  openPackId,
  onOpenPack,
  onClosePack,
  onClose,
  onPlanTrip,
}: {
  session: Session;
  items: GearItem[];
  setItems: React.Dispatch<React.SetStateAction<GearItem[]>>;
  /** The list whose checklist is showing (from the URL), or null for the list of lists. */
  openPackId: string | null;
  onOpenPack: (id: string) => void;
  onClosePack: () => void;
  onClose: () => void;
  onPlanTrip: () => void;
}) {
  const [packs, setPacks] = useState<PackList[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('trip-date');
  const [favouritesOnly, setFavouritesOnly] = useState(false);

  const [editingPack, setEditingPack] = useState<PackList | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [packToDelete, setPackToDelete] = useState<PackList | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isAddingGaps, setIsAddingGaps] = useState(false);
  const [reAddingGap, setReAddingGap] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const packsRes = await supabase.from('pack_lists').select('*').order('created_at', { ascending: false });
      if (cancelled) return;
      if (packsRes.error) {
        console.error('Failed to load pack lists:', packsRes.error);
        setLoadError(packsRes.error.message);
      } else {
        setPacks((packsRes.data || []).map(formatPackRow));
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const sortedPacks = useMemo(() => {
    const list = favouritesOnly ? packs.filter(p => p.is_favorite) : [...packs];
    const text = (v: string | null | undefined) => (v || '').toLowerCase();
    list.sort((a, b) => {
      switch (sortKey) {
        case 'trip-date': {
          // Dated trips first (soonest first), then undated by most recently saved.
          if (a.trip_date && b.trip_date) return a.trip_date.localeCompare(b.trip_date);
          if (a.trip_date) return -1;
          if (b.trip_date) return 1;
          return b.created_at.localeCompare(a.created_at);
        }
        case 'newest': return b.created_at.localeCompare(a.created_at);
        case 'name': return text(a.title).localeCompare(text(b.title));
        case 'species': return text(a.species.join(', ')).localeCompare(text(b.species.join(', '))) || text(a.title).localeCompare(text(b.title));
        case 'location': return text(a.location).localeCompare(text(b.location)) || text(a.title).localeCompare(text(b.title));
      }
    });
    return list;
  }, [packs, sortKey, favouritesOnly]);

  const updatePack = async (id: string, changes: Partial<PackList>) => {
    const previous = packs;
    setPacks(prev => prev.map(p => (p.id === id ? { ...p, ...changes } : p)));
    const { error } = await supabase.from('pack_lists').update(changes).eq('id', id);
    if (error) {
      console.error('Failed to update pack list:', error);
      alert(`Couldn't save that change: ${error.message}`);
      setPacks(previous);
      return false;
    }
    return true;
  };

  const openEdit = (pack: PackList) => {
    setEditingPack(pack);
    setEditTitle(pack.title);
    setEditDate(pack.trip_date || '');
  };

  const saveEdit = async () => {
    if (!editingPack || !editTitle.trim()) return;
    setIsSavingEdit(true);
    const ok = await updatePack(editingPack.id, { title: editTitle.trim(), trip_date: editDate || null });
    setIsSavingEdit(false);
    if (ok) setEditingPack(null);
  };

  const confirmDelete = async () => {
    if (!packToDelete) return;
    setIsDeleting(true);
    const { error } = await supabase.from('pack_lists').delete().eq('id', packToDelete.id);
    setIsDeleting(false);
    if (error) {
      alert(`Couldn't delete the pack list: ${error.message}`);
      return;
    }
    setPacks(prev => prev.filter(p => p.id !== packToDelete.id));
    setPackToDelete(null);
  };

  const openPack = (openPackId && packs.find(p => p.id === openPackId)) || null;
  const openEntries = buildPackEntries(openPack?.plan ?? null, items, {
    hidden: openPack?.hidden_items, custom: openPack?.custom_items,
  });
  const openGaps = buildPackGaps(openPack?.plan ?? null, openPack?.added_gaps ?? [], items, loading);

  const togglePacked = (id: string) => {
    if (!openPack) return;
    const checked = openPack.checked.includes(id) ? openPack.checked.filter(x => x !== id) : [...openPack.checked, id];
    updatePack(openPack.id, { checked });
  };

  const removeEntry = (entry: PackEntry) => {
    if (!openPack) return;
    const checked = openPack.checked.filter(id => id !== entry.id);
    if (entry.custom) {
      updatePack(openPack.id, { custom_items: openPack.custom_items.filter(c => c.id !== entry.id), checked });
    } else if (!openPack.hidden_items.includes(entry.id)) {
      updatePack(openPack.id, { hidden_items: [...openPack.hidden_items, entry.id], checked });
    }
  };

  const restoreEntry = (entry: PackEntry) => {
    if (!openPack) return;
    if (entry.custom) {
      if (!openPack.custom_items.some(c => c.id === entry.id)) {
        updatePack(openPack.id, {
          custom_items: [...openPack.custom_items, { id: entry.id, name: entry.name, ...(entry.gearId ? { gearId: entry.gearId } : {}) }],
        });
      }
    } else {
      updatePack(openPack.id, { hidden_items: openPack.hidden_items.filter(id => id !== entry.id) });
    }
  };

  const reAddGap = async (gapName: string) => {
    if (!openPack || reAddingGap) return;
    setReAddingGap(gapName);
    const result = await addGapsToRestock({
      userId: session.user.id,
      plan: openPack.plan,
      addedGaps: openPack.added_gaps,
      items,
      location: openPack.location || '',
      species: openPack.species,
      only: [gapName],
    });
    setReAddingGap(null);
    if (result.error) {
      alert(`Couldn't add it back to your restock list: ${result.error}`);
      return;
    }
    if (result.inserted.length) setItems(prev => [...result.inserted, ...prev]);
  };

  const addOpenGaps = async () => {
    if (!openPack || isAddingGaps) return;
    setIsAddingGaps(true);
    const result = await addGapsToRestock({
      userId: session.user.id,
      plan: openPack.plan,
      addedGaps: openPack.added_gaps,
      items,
      location: openPack.location || '',
      species: openPack.species,
    });
    setIsAddingGaps(false);
    if (result.error) {
      alert(`Couldn't add to your restock list: ${result.error}`);
      return;
    }
    if (result.inserted.length) setItems(prev => [...result.inserted, ...prev]);
    if (result.newlyAdded.length) updatePack(openPack.id, { added_gaps: [...openPack.added_gaps, ...result.newlyAdded] });
  };

  return (
    <>
      {openPackId ? null : (
      <div>
        <SectionHeader
          title="My pack lists"
          subtitle="Saved trip plans and packing checklists."
          onClose={onClose}
        />

        {/* Controls */}
        <div className="flex items-end justify-between gap-2.5 pb-3">
          <label className="grid gap-1 flex-1 min-w-0 max-w-[220px]">
            <span className="text-sm pl-1">Sort by</span>
            <select
              id="pack-sort"
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)}
              className="t-sel min-h-[52px] w-full rounded-[18px] bg-[#eff0ef] pl-3.5 text-base"
            >
              {(Object.keys(SORT_LABELS) as SortKey[]).map(k => (
                <option key={k} value={k}>{SORT_LABELS[k]}</option>
              ))}
            </select>
          </label>
          <button onClick={() => setFavouritesOnly(v => !v)} aria-pressed={favouritesOnly} className="t-chip on-page min-h-[52px] shrink-0">
            <Star className="fill-current" /> Favourites
          </button>
        </div>

        {/* List */}
        <div>
          {loading ? (
            <div className="t-empty"><Loader2 className="animate-spin" /> Loading your pack lists…</div>
          ) : loadError ? (
            <div role="alert" className="t-msg on-page">
              Couldn&apos;t load your pack lists. Please refresh and try again.
            </div>
          ) : sortedPacks.length === 0 ? (
            <div className="t-box t-empty">
              {favouritesOnly ? (
                <p>No favourite pack lists yet. Tap the star on a list to add it.</p>
              ) : (
                <>
                  <p>No saved pack lists yet.</p>
                  <p className="mt-1">Plan a trip, then tap <b>Save pack list</b>.</p>
                  <button onClick={onPlanTrip} className="t-btn mt-5">Plan a trip</button>
                </>
              )}
            </div>
          ) : (
            sortedPacks.map(pack => {
              const entries = buildPackEntries(pack.plan, items, { hidden: pack.hidden_items, custom: pack.custom_items });
              const packed = pack.checked.filter(id => entries.some(e => e.id === id)).length;
              const pct = entries.length ? Math.round((packed / entries.length) * 100) : 0;
              const photos = entries.map(e => e.image).filter((u): u is string => !!u).slice(0, 4);
              return (
                <article key={pack.id} className="t-box">
                  <div className="relative">
                    <button onClick={() => onOpenPack(pack.id)} tabIndex={-1} aria-hidden="true" className="t-strip">
                      {photos.length > 0
                        // eslint-disable-next-line @next/next/no-img-element
                        ? photos.map((src, i) => <img key={`${i}-${src}`} src={src} alt="" loading="lazy" />)
                        : <span className="t-blank"><Package /></span>}
                    </button>
                    <button
                      onClick={() => updatePack(pack.id, { is_favorite: !pack.is_favorite })}
                      className="t-nick"
                      aria-label={pack.is_favorite ? 'Remove from favourites' : 'Add to favourites'}
                      aria-pressed={pack.is_favorite}
                    >
                      <Star />
                    </button>
                  </div>

                  <div className="px-2 pt-3 pb-1">
                    <button onClick={() => onOpenPack(pack.id)} className="w-full text-left">
                      <h2 className="t-h3">{pack.title}</h2>
                      <span className="mt-1 flex flex-wrap gap-x-3.5 text-[15px]">
                        {pack.trip_date && <span>{formatTripDate(pack.trip_date)}</span>}
                        {pack.location && <span>{pack.location}</span>}
                        {pack.species.length > 0 && <span>{pack.species.join(', ')}</span>}
                      </span>
                    </button>

                    <div className="flex items-center gap-3 py-3 text-[15px]">
                      <div className="t-pb flex-1"><i style={{ width: `${pct}%` }} /></div>
                      <span>{entries.length ? `${packed} of ${entries.length} packed` : 'No gear'}</span>
                    </div>

                    <div className="flex gap-2">
                      <button onClick={() => onOpenPack(pack.id)} className="t-btn flex-1 min-h-[46px]" aria-label={`Open ${pack.title}`}>Open</button>
                      <button onClick={() => openEdit(pack)} className="t-btn3" aria-label={`Edit ${pack.title}`}>Edit</button>
                      <button onClick={() => setPackToDelete(pack)} className="t-btn3" aria-label={`Delete ${pack.title}`}>Delete</button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
      )}

      {/* Checklist (/packs/<id>) */}
      {openPackId && !openPack && !loading && (
        <div>
          <SectionHeader title="Pack list not found" subtitle="It may have been deleted." onClose={onClosePack} closeLabel="Back to my pack lists" />
        </div>
      )}
      {openPackId && !openPack && loading && (
        <div className="t-empty"><Loader2 className="animate-spin" aria-label="Loading" /></div>
      )}
      {openPack && (
        <PackChecklist
          title={openPack.title}
          tripLabel={[formatTripDate(openPack.trip_date), openPack.location, openPack.species.join(', '), openPack.conditions].filter(Boolean).join(', ')}
          tactics={openPack.plan.trip_summary}
          entries={openEntries}
          gaps={openGaps}
          checked={new Set(openPack.checked)}
          onToggle={togglePacked}
          onReset={() => updatePack(openPack.id, { checked: [] })}
          onAddGaps={addOpenGaps}
          isAddingGaps={isAddingGaps}
          onReAddGap={reAddGap}
          reAddingGap={reAddingGap}
          onRemoveEntry={removeEntry}
          onRestoreEntry={restoreEntry}
          hiddenCount={countHiddenGear(openPack.plan, items, openPack.hidden_items)}
          onRestoreHidden={() => updatePack(openPack.id, { hidden_items: [] })}
          onAddCustom={(name) => updatePack(openPack.id, { custom_items: [...openPack.custom_items, newCustomItem(name)] })}
          inventory={inventoryPickerItems(items)}
          onAddFromInventory={(ids) => {
            const next = applyInventoryAdds(openPack.plan, items, openPack.hidden_items, openPack.custom_items, ids);
            updatePack(openPack.id, { hidden_items: next.hidden, custom_items: next.custom });
          }}
          onClose={onClosePack}
        />
      )}

      {/* Rename / date */}
      {editingPack && (
        <div className="t-scrim z-[70]" role="dialog" aria-modal="true" aria-labelledby="edit-pack-title">
          <div className="t-mid">
            <div className="t-pop">
              <div className="t-pophead">
                <div><h2 id="edit-pack-title" className="t-h2">Edit pack list</h2></div>
                <CloseButton onClick={() => setEditingPack(null)} />
              </div>
              <div className="grid gap-3.5">
                <label className="t-field">
                  <span>Name</span>
                  <input id="edit-title" type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={80} className="t-in" />
                </label>
                <div className="t-field">
                  <span><label htmlFor="edit-date">Trip date (optional)</label></span>
                  <div className="flex gap-2">
                    <input id="edit-date" type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} className="t-in flex-1" />
                    {editDate && <button onClick={() => setEditDate('')} className="t-btn3">Clear</button>}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setEditingPack(null)} className="t-btn3">Cancel</button>
                  <button onClick={saveEdit} disabled={isSavingEdit || !editTitle.trim()} className="t-btn flex-1">
                    {isSavingEdit && <Loader2 className="animate-spin" />} Save
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete */}
      {packToDelete && (
        <div className="t-scrim z-[70]" role="alertdialog" aria-modal="true" aria-labelledby="delete-pack-title">
          <div className="t-mid">
            <div className="t-pop">
              <div className="px-2.5 pt-3 pb-5">
                <h3 id="delete-pack-title" className="t-h2">Delete this pack list?</h3>
                <p className="mt-2.5 [overflow-wrap:anywhere]">
                  <b>{packToDelete.title}</b> will be deleted. Your gear and restock list aren&apos;t affected.
                </p>
              </div>
              <div className="t-two">
                <button onClick={() => setPackToDelete(null)} className="t-btn3 min-h-[54px]">Cancel</button>
                <button onClick={confirmDelete} disabled={isDeleting} className="t-btn2 min-h-[54px]">
                  {isDeleting ? <Loader2 className="animate-spin" aria-label="Deleting" /> : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
