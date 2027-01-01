'use client';

import React, { useState, useEffect, useRef } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import AuthGate from './AuthGate';
import ZoomLightbox from './ZoomLightbox';
import Wordmark from './Wordmark';
import LegalFooter from './LegalFooter';
import PackChecklist, { GapList, SavedNote, type PackEntry } from './PackChecklist';
import { usePathname, useRouter } from 'next/navigation';
import SectionHeader from './SectionHeader';
import PackListsSection from './PackListsSection';
import { AmazonLink, AmazonDisclosure } from './AmazonLink';
import NamePrompt from './NamePrompt';
import ShareCardSheet from './ShareCardSheet';
import { enhanceImage, enhancedPath, originalOfEnhanced, storagePathOf } from '../lib/enhance';
import AddToPackSheet from './AddToPackSheet';
import { PENDING_CLAIM_KEY, UUID_RE } from '../lib/sharedCards';
import OnboardingCards, { ONBOARDING_STEP_IDS, type OnboardingStepId } from './OnboardingCards';
import { firstNameOf } from '../lib/profile';
import { GEAR_TYPES,
  type GearItem, type ItemTip, type TripPlan, type CustomPackItem,
  SUGGESTED_NOTE_PREFIX, normalizePlan, formatGearRow, formatPackRow, splitSpecies, defaultPackTitle,
  buildPackEntries, buildPackGaps, addGapsToRestock, countHiddenGear, normalizeCustomItems, newCustomItem,
  inventoryPickerItems, applyInventoryAdds,
} from '../lib/gear';
import {
  Star,
  Trash2,
  ShoppingBag,
  List,
  Plus,
  Loader2,
  X,
  ArrowUp,
  Package,
  Camera,
  Wand2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Check,
  ZoomIn,
  Search,
  LogOut,
  ListChecks,
  MapPin,
  RectangleVertical,
  LayoutGrid,
  MoreHorizontal,
} from 'lucide-react';
import CloseButton from './CloseButton';
const PRESET_ENVIRONMENTS = [
  'Estuary & River',
  'Surf & Rock',
  'Freshwater & Dam',
  'Offshore & Reef',
  'Pond & Canal'
];

interface SavedTrip {
  plan: TripPlan;
  location?: string;
  species?: string;
  conditions?: string;
  checked: string[];
  addedGaps: string[];
  hidden: string[];
  custom: CustomPackItem[];
  packId?: string;
}

function loadSavedTrip(key: string): SavedTrip | null {
  try {
    if (typeof window === 'undefined') return null;
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (!saved?.plan) return null;
    return {
      plan: normalizePlan(saved.plan),
      location: typeof saved.location === 'string' ? saved.location : undefined,
      species: typeof saved.species === 'string' ? saved.species : undefined,
      conditions: typeof saved.conditions === 'string' ? saved.conditions : undefined,
      checked: Array.isArray(saved.checked) ? saved.checked.map(String) : [],
      addedGaps: Array.isArray(saved.addedGaps) ? saved.addedGaps.map(String) : [],
      hidden: Array.isArray(saved.hidden) ? saved.hidden.map(String) : [],
      custom: normalizeCustomItems(saved.custom),
      packId: typeof saved.packId === 'string' ? saved.packId : undefined,
    };
  } catch {
    return null; // Storage blocked or corrupt: start fresh.
  }
}

interface OnboardingState {
  dismissed: OnboardingStepId[];
  completed: OnboardingStepId[];
  hidden: boolean;
  force: boolean;
  swiped: boolean;
  shared: boolean;
}

function readOnboarding(meta: Record<string, unknown> | undefined): OnboardingState {
  const o = (meta?.onboarding ?? {}) as Partial<Record<keyof OnboardingState, unknown>>;
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is OnboardingStepId => ONBOARDING_STEP_IDS.includes(x as OnboardingStepId)) : []);
  return {
    dismissed: ids(o.dismissed),
    completed: ids(o.completed),
    hidden: o.hidden === true,
    force: o.force === true,
    swiped: o.swiped === true,
    shared: o.shared === true,
  };
}

/**
 * Bought from the restock list (a trip-plan suggestion) and no photo yet:
 * waiting to arrive. Adding a photo turns it into a normal gear card.
 */
function isOnTheWay(item: GearItem): boolean {
  return !item.is_ghost
    && !!item.notes?.startsWith(SUGGESTED_NOTE_PREFIX)
    && !(item.image_urls || []).some(Boolean) && !item.image_url;
}

function OnTheWayTag() {
  return <span className="t-tag">On its way</span>;
}

function GiftedTag({ from }: { from: string }) {
  return <span title={`Gifted by ${from}`} className="t-tag">From {from}</span>;
}

function GearPlaceholder() {
  return <span className="t-blank"><Package /></span>;
}

/** "Tag the places you'll use it" buttons, shared by the add and edit forms. */
function PlaceTags({ selected, onToggle }: { selected: string[]; onToggle: (tag: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {PRESET_ENVIRONMENTS.map((tag) => {
        const on = selected.includes(tag);
        return (
          <button type="button" key={tag} onClick={() => onToggle(tag)} aria-pressed={on} className="t-chip min-h-[46px] pl-2.5 text-[15px]">
            {on ? <Check /> : <Plus />}{tag}
          </button>
        );
      })}
    </div>
  );
}

/** Sheet that covers the page under the header, leaving the header and phone bar usable. */
function Cover({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
  }, []);
  return <div ref={ref} tabIndex={-1} role="dialog" aria-label={label} className="t-over outline-none">{children}</div>;
}

/** Edit pop-ups: dark scrim, one pale panel, title and the shared X. */
function Popup({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="t-scrim z-50" role="dialog" aria-modal="true" aria-label={title}>
      <div className="t-mid">
        <div className={`t-pop ${wide ? 'wide' : ''}`}>
          <div className="t-pophead">
            <div><h2 className="t-h2">{title}</h2></div>
            <CloseButton onClick={onClose} />
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

function PopupButtons({ label, busy, disabled, onSave, onCancel }: { label: string; busy: boolean; disabled: boolean; onSave: () => void; onCancel: () => void }) {
  return (
    <div className="flex gap-2">
      <button onClick={onCancel} className="t-btn3">Cancel</button>
      <button onClick={onSave} disabled={disabled} className="t-btn flex-1">{busy && <Loader2 className="animate-spin" />}{label}</button>
    </div>
  );
}

type GearFieldValues = { brand: string; name: string; color: string; depth: string; type: string; species: string };

/** Brand, name, colour, specs, category and species: shared by Add gear and Edit specs. */
function GearFields({ values, onChange, placeholders = false }: { values: GearFieldValues; onChange: (patch: Partial<GearFieldValues>) => void; placeholders?: boolean }) {
  const text = (key: keyof GearFieldValues, label: string, example: string, required = false) => (
    <label className="t-field">
      <span>{label}{required && ' *'}</span>
      <input
        type="text"
        required={required}
        placeholder={placeholders ? example : undefined}
        value={values[key]}
        onChange={(e) => onChange({ [key]: e.target.value })}
        className="t-in"
      />
    </label>
  );
  return (
    <div className="t-two !gap-y-3.5">
      {text('brand', 'Brand', 'e.g. Chasebaits', true)}
      {text('name', 'Item name', 'e.g. The Swinger', true)}
      {text('color', 'Colourway', 'e.g. Natural Green', true)}
      {text('depth', 'Gear specs', 'e.g. 9g, 90mm')}
      <label className="t-field">
        <span>Category</span>
        <select value={values.type} onChange={(e) => onChange({ type: e.target.value })} className="t-in">
          {GEAR_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      {text('species', 'Species', 'e.g. Bass, Bream, Flathead')}
    </div>
  );
}

/** Up to four photos with remove and "hero" controls, plus the add-photo tile. Shared by Add gear and Edit photos. */
function PhotoGrid({
  photos, onRemove, onPin, uploading, disabled, onUpload, emptyLabel,
}: {
  photos: string[];
  onRemove: (index: number) => void;
  onPin: (index: number) => void;
  uploading: boolean;
  disabled: boolean;
  onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  emptyLabel: string;
}) {
  return (
    <div className="t-aph">
      {photos.map((url, idx) => (
        <div key={idx} className="t-pic">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div className="t-ph"><img src={url} alt={`Photo ${idx + 1}`} /></div>
          <button type="button" onClick={() => onRemove(idx)} className="t-nick" title="Remove photo" aria-label={`Remove photo ${idx + 1}`}>
            <X />
          </button>
          {idx === 0 ? (
            <span className="t-cut"><Star aria-hidden="true" />Hero cover</span>
          ) : (
            <button type="button" onClick={() => onPin(idx)} className="t-cut" title="Use as the main photo" aria-label={`Pin photo ${idx + 1} as hero`}>Pin hero</button>
          )}
        </div>
      ))}
      {photos.length < 4 && (
        <label className="t-snap">
          {uploading ? <Loader2 className="animate-spin" aria-label="Uploading" /> : <><Camera /><span>{photos.length === 0 ? emptyLabel : 'Add photo'}</span></>}
          <input type="file" accept="image/*" capture="environment" onChange={onUpload} disabled={disabled} className="sr-only" />
        </label>
      )}
    </div>
  );
}

const compressImageCrisp = (file: File): Promise<Blob> => {
  return new Promise((resolve) => {
    if (file.size < 1.5 * 1024 * 1024) {
      resolve(file);
      return;
    }

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_DIMENSION = 2048;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_DIMENSION) {
            height *= MAX_DIMENSION / width;
            width = MAX_DIMENSION;
          }
        } else {
          if (height > MAX_DIMENSION) {
            width *= MAX_DIMENSION / height;
            height = MAX_DIMENSION;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);
        }

        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else resolve(file);
          },
          'image/jpeg',
          0.88
        );
      };
    };
  });
};

function CardCarousel({
  item,
  onEditPhotos,
  onToggleFavorite,
  onZoomImage,
  onOpenDetails,
  wide = false,
}: {
  item: GearItem;
  /** Single-column view: room for every button and label on phones too. */
  wide?: boolean;
  onEditPhotos: (item: GearItem) => void;
  onToggleFavorite: (id: string, currentStatus: boolean) => void;
  onZoomImage: (url: string, all?: string[]) => void;
  onOpenDetails: (item: GearItem) => void;
}) {
  const realImages = (item.image_urls && item.image_urls.length > 0 ? item.image_urls : [item.image_url]).filter(Boolean);
  const images = realImages.length > 0 ? realImages : [''];

  // Photos only: specs, notes and actions live in the details sheet.
  const totalSlides = images.length;
  const [currentIndex, setCurrentIndex] = useState(0);

  const cardRef = useRef<HTMLDivElement>(null);
  // Becomes true once the card is near the viewport; from then on every photo
  // on the card is mounted (and so fetched + decoded) for instant swiping.
  const [shouldPreload, setShouldPreload] = useState(false);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || shouldPreload) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShouldPreload(true);
          observer.disconnect();
        }
      },
      { rootMargin: '300px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [shouldPreload]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          setCurrentIndex(0);
        }
      },
      { threshold: 0.1 }
    );

    const currentRef = cardRef.current;
    if (currentRef) {
      observer.observe(currentRef);
    }

    return () => {
      if (currentRef) {
        observer.unobserve(currentRef);
      }
    };
  }, []);

  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);

  const minSwipeDistance = 40;

  const prevSlide = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setCurrentIndex((prev) => (prev === 0 ? totalSlides - 1 : prev - 1));
  };

  const nextSlide = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setCurrentIndex((prev) => (prev === totalSlides - 1 ? 0 : prev + 1));
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientX);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    setTouchEnd(e.targetTouches[0].clientX);
  };

  const handleTouchEnd = () => {
    if (!touchStart || !touchEnd || totalSlides < 2) return;
    const distance = touchStart - touchEnd;
    if (distance > minSwipeDistance) nextSlide();
    else if (distance < -minSwipeDistance) prevSlide();
  };

  const hasPhoto = !!images[currentIndex];

  return (
    <div
      ref={cardRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="t-pic select-none"
    >
      {/* Tapping the photo opens details. Keyboard and screen-reader users get the Details button instead. */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => onOpenDetails(item)}
        className="absolute inset-0 z-[1] rounded-[21px]"
      />

      {/* All photos stay mounted and decoded; only opacity changes on swipe. */}
      <div className="t-ph">
        {images.map((src, idx) =>
          !src ? (
            !isOnTheWay(item) ? (
              <GearPlaceholder key="placeholder" />
            ) : (
              <div key="on-the-way" className={`absolute inset-0 flex flex-col items-start gap-2 p-2.5 ${wide ? 'pr-16' : ''}`}>
                <span className="t-tag t-name text-sm py-1">On its way</span>
                {wide && <span className="text-[15px]">Add photos and specs when it arrives.</span>}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onEditPhotos(item); }}
                  className="t-btn2 relative z-[2] min-h-10 px-3.5 text-sm"
                >
                  Add photos
                </button>
              </div>
            )
          ) : idx === 0 || shouldPreload ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${idx}-${src}`}
              src={src}
              alt={`${item.name} photo ${idx + 1}`}
              decoding="async"
              draggable={false}
              className={`absolute inset-0 pointer-events-none transition-opacity duration-150 ${
                idx === currentIndex ? 'opacity-100' : 'opacity-0'
              }`}
            />
          ) : null
        )}
      </div>

      <button
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite(item.id, item.is_favorite);
        }}
        className="t-nick"
        title={item.is_favorite ? 'Remove from favourites' : 'Add to favourites'}
        aria-label={`Favourite ${item.name}`}
        aria-pressed={item.is_favorite}
      >
        <Star />
      </button>

      {hasPhoto && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onZoomImage(images[currentIndex], realImages);
          }}
          className={`t-float top-1.5 left-1.5 ${wide ? '' : 't-hover max-sm:hidden'}`}
          title="Zoom photo"
          aria-label={`Zoom photo of ${item.name}`}
        >
          <ZoomIn />
        </button>
      )}

      {totalSlides > 1 && (
        <>
          <button onClick={prevSlide} className="t-float t-hover hidden sm:grid left-1.5 top-1/2 -translate-y-1/2" aria-label="Previous photo">
            <ChevronLeft />
          </button>
          <button onClick={nextSlide} className="t-float t-hover hidden sm:grid right-1.5 top-1/2 -translate-y-1/2" aria-label="Next photo">
            <ChevronRight />
          </button>
          <span className="t-dots" aria-hidden="true">
            {images.map((_, idx) => <i key={idx} data-on={currentIndex === idx} />)}
          </span>
          <span className="sr-only" aria-live="polite">Photo {currentIndex + 1} of {totalSlides}</span>
        </>
      )}

      <h3 className="t-cut t-name cursor-pointer" onClick={() => onOpenDetails(item)}><span className="clamp">{item.name}</span></h3>
    </div>
  );
}

/** One item in a gear section: photo with its name and star cut in, then the small print. */
function GearCard({
  item, single, onEditPhotos, onToggleFavorite, onZoomImage, onOpenDetails, children,
}: {
  item: GearItem;
  single: boolean;
  onEditPhotos: (item: GearItem) => void;
  onToggleFavorite: (id: string, currentStatus: boolean) => void;
  onZoomImage: (url: string, all?: string[]) => void;
  onOpenDetails: (item: GearItem) => void;
  /** Extra controls under the caption (the single-column view's filter tags). */
  children?: React.ReactNode;
}) {
  const spec = item.depth && item.depth !== 'N/A' ? item.depth : '';
  return (
    <article className="t-card">
      <CardCarousel
        item={item}
        onEditPhotos={onEditPhotos}
        onToggleFavorite={onToggleFavorite}
        onZoomImage={onZoomImage}
        onOpenDetails={onOpenDetails}
        wide={single}
      />
      <div className="t-cap cursor-pointer" onClick={() => onOpenDetails(item)}>
        <div className="flex items-baseline justify-between gap-2">
          <span className="min-w-0">{item.brand}</span>
          {spec && <span className={`spec text-right ${single ? '' : 'max-sm:hidden'}`}>{spec}</span>}
        </div>
        {isOnTheWay(item) ? <OnTheWayTag /> : item.gifted_from ? <GiftedTag from={item.gifted_from} /> : <p>{item.color}</p>}
        {!children && (
          <>
            {!!item.environment_tags?.length && <p className="max-sm:hidden">{item.environment_tags.join(', ')}</p>}
            <p>{item.type}</p>
          </>
        )}
        <button
          onClick={(e) => { e.stopPropagation(); onOpenDetails(item); }}
          className="t-more"
          title="Details and actions"
          aria-label={`Details for ${item.name}`}
        >
          <MoreHorizontal />
        </button>
      </div>
      {children}
    </article>
  );
}

/** Single-column view: location and category tags that filter the grid. */
function CardTagFooter({
  item, activeCategory, activeLocation, onCategory, onLocation,
}: {
  item: GearItem;
  activeCategory: string | null;
  activeLocation: string | null;
  onCategory: (type: string) => void;
  onLocation: (env: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2 pt-2.5 px-[5px]">
      <button onClick={() => onCategory(item.type)} aria-pressed={activeCategory === item.type} title={`Show all ${item.type}`} className="t-chip text-[15px]">
        {item.type}
      </button>
      {item.environment_tags?.map((env) => (
        <button key={env} onClick={() => onLocation(env)} aria-pressed={activeLocation === env} title={`Show gear for ${env}`} className="t-chip text-[15px]">
          {env}
        </button>
      ))}
    </div>
  );
}

/** "Tips for using this item": AI tactics kept on the item, each removable. Collapsed until opened. */
function ItemTipsPanel({
  tips, loading, error, open, onToggle, onDelete, onMore,
}: {
  tips: ItemTip[];
  loading: boolean;
  error: string | null;
  open: boolean;
  onToggle: () => void;
  onDelete: (id: string) => void;
  onMore: () => void;
}) {
  if (tips.length === 0 && !loading && !error) return null;
  const expanded = open || (tips.length === 0 && (loading || !!error));
  return (
    <div id="item-tips-panel" className="t-fold mb-2 scroll-mt-36">
      <button onClick={onToggle} aria-expanded={expanded} aria-controls="item-tips-list">
        <b>Tactics</b>
        {tips.length > 0 && <span>{tips.length} {tips.length === 1 ? 'tip' : 'tips'}</span>}
        {loading && <Loader2 className="w-[18px] h-[18px] animate-spin" />}
        <u>{expanded ? 'Hide' : 'Show'}</u>
      </button>
      {expanded && (
        <div id="item-tips-list" className="pb-2.5">
          {tips.length > 0 && (
            <ul>
              {tips.map((t) => (
                <li key={t.id} className="flex items-start gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    {t.title && <p className="font-bold">{t.title}</p>}
                    <p>{t.tip}</p>
                  </div>
                  <button
                    onClick={() => onDelete(t.id)}
                    className="t-iconbtn -mr-3 -mt-2"
                    aria-label={`Delete tip: ${t.title || t.tip.slice(0, 40)}`}
                    title="Delete this tip"
                  >
                    <Trash2 className="!w-[18px] !h-[18px]" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {loading && <p className="flex items-center gap-2 py-2">Asking the AI guide…</p>}
          {error && !loading && <p role="alert" className="font-semibold py-2">{error}</p>}
          {tips.length > 0 && !loading && <button onClick={onMore} className="t-lnk">More tips</button>}
        </div>
      )}
    </div>
  );
}

function GearDetailSheet({
  item,
  onClose,
  onEditSpecs,
  onEditNotes,
  onEditPhotos,
  onToggleGhost,
  onDeleteItem,
  onShareCard,
  onAddToPack,
  onGetTips,
  onDeleteTip,
  tipsLoading,
  tipsError,
  onFilterBrand,
  onFilterCategory,
  onFilterLocation,
  onZoomImage,
}: {
  item: GearItem;
  onClose: () => void;
  onZoomImage: (url: string, all?: string[]) => void;
  onEditSpecs: (item: GearItem) => void;
  onEditNotes: (item: GearItem) => void;
  onEditPhotos: (item: GearItem) => void;
  onToggleGhost: (id: string, currentStatus: boolean, opts?: { withUndo?: boolean }) => void;
  onDeleteItem: (item: GearItem) => void;
  onShareCard: (item: GearItem) => void;
  onAddToPack: (item: GearItem) => void;
  onGetTips: (item: GearItem) => void;
  onDeleteTip: (item: GearItem, tipId: string) => void;
  tipsLoading: boolean;
  tipsError: string | null;
  onFilterBrand: (brand: string) => void;
  onFilterCategory: (type: string) => void;
  onFilterLocation: (env: string) => void;
}) {
  const doneRef = useRef<HTMLButtonElement>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  // Tactics start collapsed; they open when the user asks for tips.
  const [tipsOpen, setTipsOpen] = useState(false);
  useEffect(() => { if (tipsLoading) setTipsOpen(true); }, [tipsLoading]);
  const scrollToTips = () =>
    requestAnimationFrame(() => document.getElementById('item-tips-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    doneRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
  }, []);

  const spec = item.depth && item.depth !== 'N/A' ? item.depth : '';
  const photos = (item.image_urls && item.image_urls.length > 0 ? item.image_urls : [item.image_url]).filter((u): u is string => !!u);
  const added = item.created_at ? new Date(item.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const then = (fn: () => void) => () => { onClose(); fn(); };

  const [hero, ...extra] = photos;

  return (
    <div
      role="dialog"
      aria-labelledby="gear-detail-title"
      className="t-over"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="t-wrap">
        <div className="t-box sm:grid sm:grid-cols-[1.1fr_1fr] sm:items-start">
          <div className="t-shots">
            {hero ? (
              <button onClick={() => onZoomImage(hero, photos)} aria-label={`Zoom photo 1 of ${item.name}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={hero} alt={item.name} />
              </button>
            ) : (
              <div className="relative rounded-[21px] overflow-hidden aspect-[1.4]"><GearPlaceholder /></div>
            )}
            {extra.length > 0 && (
              <div className={`extra ${extra.length === 1 ? 'one' : extra.length >= 3 ? 'three' : ''}`}>
                {extra.map((src, i) => (
                  <button key={src} onClick={() => onZoomImage(src, photos)} aria-label={`Zoom photo ${i + 2} of ${item.name}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative px-1.5 pt-1.5 pb-2 sm:pt-4 sm:pr-3.5 sm:pl-[22px]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <button onClick={then(() => onFilterBrand(item.brand))} className="min-h-8 text-left" title={`Show all ${item.brand} gear`}>
                  {item.brand}
                </button>
                {/* Phones: the name is cut into the corner of the big photo. */}
                <h2
                  id="gear-detail-title"
                  className="t-h1 t-namecut"
                >
                  {item.name}
                </h2>
              </div>
              <CloseButton ref={doneRef} onClick={onClose} />
            </div>

            <dl className="t-dl pt-3 px-0.5">
              {item.color && <div><dt>Colour</dt><dd>{item.color}</dd></div>}
              {spec && <div><dt>Specs</dt><dd>{spec}</dd></div>}
              {item.species.length > 0 && <div><dt>Species</dt><dd>{item.species.join(', ')}</dd></div>}
              {item.gifted_from && <div><dt>From</dt><dd><span className="t-tag">{item.gifted_from}</span></dd></div>}
              {added && <div><dt>Added</dt><dd>{added}</dd></div>}
            </dl>

            <div className="t-acts mt-5">
              <button onClick={() => onAddToPack(item)}><ListChecks /> Add to list</button>
              <button
                onClick={() => {
                  const tipCount = item.tips?.length ?? 0;
                  if (tipCount > 0) setTipsOpen(true); else onGetTips(item);
                  scrollToTips();
                }}
                disabled={tipsLoading}
              >
                {tipsLoading ? <Loader2 className="animate-spin" /> : <MapPin />} Get tactics
              </button>
              <button onClick={then(() => onShareCard(item))}><ShoppingBag /> Share or gift</button>
              <button onClick={then(() => onToggleGhost(item.id, item.is_ghost, { withUndo: true }))}>
                <Check /> {item.is_ghost ? 'Mark replaced' : 'Replace it'}
              </button>
            </div>

            <div className="mt-6 mb-5">
              <p className="mb-2">Show similar gear</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={then(() => onFilterCategory(item.type))} className="t-chip">{item.type}</button>
                {item.environment_tags?.map((env) => (
                  <button key={env} onClick={then(() => onFilterLocation(env))} className="t-chip">{env}</button>
                ))}
              </div>
            </div>

            <ItemTipsPanel
              tips={item.tips || []}
              loading={tipsLoading}
              error={tipsError}
              open={tipsOpen}
              onToggle={() => setTipsOpen((o) => !o)}
              onDelete={(id) => onDeleteTip(item, id)}
              onMore={() => onGetTips(item)}
            />

            <div className="t-fold">
              {item.notes ? (
                <button onClick={() => setNotesOpen((o) => !o)} aria-expanded={notesOpen} aria-controls="item-notes-body">
                  <b>Notes</b><u>{notesOpen ? 'Hide' : 'Show'}</u>
                </button>
              ) : (
                <button onClick={then(() => onEditNotes(item))}><b>Notes</b><u>Add notes</u></button>
              )}
              {item.notes && notesOpen && (
                <p id="item-notes-body" className="pb-4 whitespace-pre-wrap [overflow-wrap:anywhere]">{item.notes}</p>
              )}
            </div>

            <p className="mt-6 mb-2">Edit</p>
            <div className="grid grid-cols-3 gap-2">
              <button onClick={then(() => onEditSpecs(item))} className="t-btn3 rounded-[20px] px-2">Specs</button>
              <button onClick={then(() => onEditNotes(item))} className="t-btn3 rounded-[20px] px-2">Notes</button>
              <button onClick={then(() => onEditPhotos(item))} className="t-btn3 rounded-[20px] px-2">Photos</button>
            </div>
            <button onClick={then(() => onDeleteItem(item))} className="t-lnk mx-auto mt-2 !flex min-h-[46px] text-base font-semibold">Delete</button>
          </div>
        </div>
      </div>
    </div>
  );
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export default function TackleboxApp() {
  return <AuthGate>{(session) => <TackleboxIQ session={session} />}</AuthGate>;
}

type Section = 'gear' | 'plan' | 'plan-checklist' | 'packs' | 'pack-checklist' | 'restock';

/** Gear grid scroll position, restored when coming back from a section. */
let gearScrollY = 0;

/** Which app section a path shows; every section has its own URL (see app/(app)). */
function sectionOf(pathname: string): { section: Section; packId: string | null } {
  if (pathname === '/plan') return { section: 'plan', packId: null };
  if (pathname === '/plan/checklist') return { section: 'plan-checklist', packId: null };
  if (pathname === '/restock') return { section: 'restock', packId: null };
  if (pathname === '/packs') return { section: 'packs', packId: null };
  const m = pathname.match(/^\/packs\/([^/]+)$/);
  if (m) return { section: 'pack-checklist', packId: decodeURIComponent(m[1]) };
  return { section: 'gear', packId: null };
}

function TackleboxIQ({ session }: { session: Session }) {
  const router = useRouter();
  const pathname = usePathname() || '/';
  const { section, packId: openPackId } = sectionOf(pathname);
  const goTo = (path: string) => {
    if (section === 'gear') gearScrollY = window.scrollY;
    if (path !== pathname) router.push(path);
  };
  const goHome = () => { if (pathname !== '/') router.push('/', { scroll: false }); };
  /** Which nav button (desktop row and phone bar) matches the current section. */
  const navKey: 'plan' | 'packs' | 'restock' | null =
    section === 'plan' || section === 'plan-checklist' ? 'plan'
    : section === 'packs' || section === 'pack-checklist' ? 'packs'
    : section === 'restock' ? 'restock' : null;
  const prevSectionRef = useRef<Section>(section);
  useEffect(() => {
    const prev = prevSectionRef.current;
    prevSectionRef.current = section;
    if (prev === section) return;
    if (section === 'gear') {
      const y = gearScrollY;
      requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
    } else {
      window.scrollTo(0, 0);
    }
  }, [section]);
  // Old "/?planner=1" links open the planner section.
  useEffect(() => {
    if (pathname === '/' && new URLSearchParams(window.location.search).has('planner')) router.replace('/plan');
  }, [pathname, router]);
  const [items, setItems] = useState<GearItem[]>([]);
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const detailItem = detailItemId ? items.find((i) => i.id === detailItemId) ?? null : null;
  const [loading, setLoading] = useState(true);
  // Single column, two-column grid or list; remembered on this device.
  const viewStorageKey = `tbiq:viewMode:${session.user.id}`;
  const [viewMode, setViewModeState] = useState<'single' | 'grid' | 'list'>(() => {
    try {
      const v = localStorage.getItem(viewStorageKey);
      return v === 'single' || v === 'grid' || v === 'list' ? v : 'grid';
    } catch { return 'grid'; }
  });
  const setViewMode = (v: 'single' | 'grid' | 'list') => {
    setViewModeState(v);
    try { localStorage.setItem(viewStorageKey, v); } catch { /* ignore */ }
  };
  const cardView = viewMode !== 'list';
  const isSingle = viewMode === 'single';
  // Leaving list view (logo, filters) returns to whichever card view was last used.
  const showCards = () => {
    if (viewMode !== 'list') return;
    let last: 'single' | 'grid' = 'grid';
    try { if (localStorage.getItem(`${viewStorageKey}:cards`) === 'single') last = 'single'; } catch { /* ignore */ }
    setViewMode(last);
  };
  useEffect(() => {
    if (viewMode === 'list') return;
    try { localStorage.setItem(`${viewStorageKey}:cards`, viewMode); } catch { /* ignore */ }
  }, [viewMode, viewStorageKey]);
  const [pillFilter, setPillFilter] = useState<'all' | 'favs' | 'replace' | 'gifted'>('all');
  // "Add to pack list" sheet and AI item tips, opened from the details sheet.
  const [addToPackItemId, setAddToPackItemId] = useState<string | null>(null);
  const addToPackItem = addToPackItemId ? items.find((i) => i.id === addToPackItemId) ?? null : null;
  const [tipsLoadingId, setTipsLoadingId] = useState<string | null>(null);
  const [tipsError, setTipsError] = useState<{ id: string; message: string } | null>(null);
  // Gift / hand-over link sheet for one card.
  const [shareCardItemId, setShareCardItemId] = useState<string | null>(null);
  const shareCardItem = shareCardItemId ? items.find((i) => i.id === shareCardItemId) ?? null : null;
  // Name typed into the name prompt this visit (the session metadata catches up later).
  const [typedFirstName, setTypedFirstName] = useState('');
  const [undoToast, setUndoToast] = useState<{ id: string; name: string; nowGhost: boolean } | null>(null);

  useEffect(() => {
    if (!undoToast) return;
    const t = setTimeout(() => setUndoToast(null), 5000);
    return () => clearTimeout(t);
  }, [undoToast]);
  const setIsRestockOpen = (open: boolean) => (open ? goTo('/restock') : goHome());
  // Phones: the bottom bar's Search button swaps the bar for a search field.
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const mobileSearchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (mobileSearchOpen) mobileSearchRef.current?.focus(); }, [mobileSearchOpen]);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  // Auto-enhance new photos before upload (and before the AI scan); remembered on this device.
  const autoEnhanceKey = `tbiq:autoEnhance:${session.user.id}`;
  const [autoEnhance, setAutoEnhanceState] = useState(() => {
    try { return localStorage.getItem(autoEnhanceKey) !== 'off'; } catch { return true; }
  });
  const setAutoEnhance = (on: boolean) => {
    setAutoEnhanceState(on);
    try { localStorage.setItem(autoEnhanceKey, on ? 'on' : 'off'); } catch { /* ignore */ }
  };
  const [lastUploadEnhanced, setLastUploadEnhanced] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [copiedToClipboard, setCopiedToClipboard] = useState(false);
  const [isSharingList, setIsSharingList] = useState(false);
  // First name from the account profile; shown on shared lists ("Oli's restock list").
  const firstName = firstNameOf(session.user);
  const namePromptSkipKey = `tbiq:namePromptSkipped:${session.user.id}`;
  // Getting-started tip cards. Snapshot of saved progress at load; changes are
  // kept in state and written back to the account's metadata.
  const [onboardingAtLoad] = useState(() => readOnboarding(session.user.user_metadata));
  const [accountAgeDays] = useState(() => (Date.now() - new Date(session.user.created_at).getTime()) / 86_400_000);
  const [tipsDismissed, setTipsDismissed] = useState<OnboardingStepId[]>(onboardingAtLoad.dismissed);
  const [tipsHidden, setTipsHidden] = useState(onboardingAtLoad.hidden);
  const [tipsForced, setTipsForced] = useState(onboardingAtLoad.force);
  const [tipsShowAllNow, setTipsShowAllNow] = useState(false);
  const [tipSwiped, setTipSwiped] = useState(onboardingAtLoad.swiped);
  const [listShared, setListShared] = useState(onboardingAtLoad.shared);
  const savedCompletedRef = useRef<OnboardingStepId[]>(onboardingAtLoad.completed);

  const saveOnboarding = (patch: Partial<OnboardingState>) => {
    const next: OnboardingState = {
      dismissed: tipsDismissed, completed: savedCompletedRef.current, hidden: tipsHidden,
      force: tipsForced, swiped: tipSwiped, shared: listShared, ...patch,
    };
    supabase.auth.updateUser({ data: { onboarding: next } })
      .then(({ error }) => { if (error) console.error('Failed to save tips progress:', error); });
  };

  const [namePrompt, setNamePrompt] = useState<null | 'welcome' | 'share' | 'card'>(() => {
    if (firstNameOf(session.user)) return null;
    try { return localStorage.getItem(`tbiq:namePromptSkipped:${session.user.id}`) ? null : 'welcome'; } catch { return null; }
  });

  // Trip Planner States (the planner is the /plan section)
  const setIsTripPlannerOpen = (open: boolean) => (open ? goTo('/plan') : goHome());
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  // Last trip saved on this device (the app only renders client-side, behind AuthGate).
  const tripStorageKey = `tbiq:lastTrip:${session.user.id}`;
  const [savedTrip] = useState(() => loadSavedTrip(tripStorageKey));
  const [tripLocation, setTripLocation] = useState(savedTrip?.location || 'Estuary & River');
  const [tripSpeciesInput, setTripSpeciesInput] = useState(savedTrip?.species ?? 'Flathead, Bream');
  const [tripConditions, setTripConditions] = useState(savedTrip?.conditions || 'Overcast / Low Light');
  const [currentPlan, setCurrentPlan] = useState<TripPlan | null>(savedTrip?.plan ?? null);
  const [tripPlannerError, setTripPlannerError] = useState<string | null>(null);
  const [packChecked, setPackChecked] = useState<string[]>(savedTrip?.checked ?? []);
  const [addedGapItems, setAddedGapItems] = useState<string[]>(savedTrip?.addedGaps ?? []);
  const setIsPackChecklistOpen = (open: boolean) => (open ? goTo('/plan/checklist') : goTo('/plan'));
  const [isAddingGaps, setIsAddingGaps] = useState(false);
  const [savedPackId, setSavedPackId] = useState<string | null>(savedTrip?.packId ?? null);
  const [hiddenPackItems, setHiddenPackItems] = useState<string[]>(savedTrip?.hidden ?? []);
  const [customPackItems, setCustomPackItems] = useState<CustomPackItem[]>(savedTrip?.custom ?? []);
  const [reAddingGap, setReAddingGap] = useState<string | null>(null);
  const [isSavingPack, setIsSavingPack] = useState(false);

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string | null>(null);
  const [activeBrandFilter, setActiveBrandFilter] = useState<string | null>(null);
  const [activeEnvFilter, setActiveEnvFilter] = useState<string | null>(null);

  // Sort States for List View
  const [sortField, setSortField] = useState<'name' | 'type' | 'brand'>('name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  // Zoom Lightbox State
  const [zoom, setZoom] = useState<{ images: string[]; index: number } | null>(null);
  const zoomedImageUrl = zoom ? zoom.images[zoom.index] : null;
  /** Open the photo viewer on `url`, able to swipe through `all` of the item's photos. */
  const openZoom = (url: string, all?: string[]) => {
    const images = all && all.length ? all : [url];
    setZoom({ images, index: Math.max(0, images.indexOf(url)) });
  };

  // Deletion Modal State
  const [itemToDelete, setItemToDelete] = useState<GearItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Edit Notes Modal State
  const [itemToEditNotes, setItemToEditNotes] = useState<GearItem | null>(null);
  const [editedNotes, setEditedNotes] = useState('');
  const [isSavingNotes, setIsSavingNotes] = useState(false);

  // Edit Specs Modal State
  const [itemToEditSpecs, setItemToEditSpecs] = useState<GearItem | null>(null);
  const [editedSpecs, setEditedSpecs] = useState({
    brand: '',
    name: '',
    color: '',
    depth: '',
    type: 'Hardbody',
    species: '',
    environment_tags: [] as string[]
  });
  const [isSavingSpecs, setIsSavingSpecs] = useState(false);

  // Edit Photos Modal State
  const [itemToEditPhotos, setItemToEditPhotos] = useState<GearItem | null>(null);
  const [modalPhotos, setModalPhotos] = useState<string[]>([]);
  const [isSavingPhotos, setIsSavingPhotos] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    brand: '',
    type: 'Hardbody',
    depth: '',
    color: '',
    species: '',
    notes: '',
    image_urls: [] as string[],
    environment_tags: [] as string[]
  });

  useEffect(() => {
    fetchGearItems();
  }, []);

  // Signed in from a gift link (/claim/<id>)? Go back there to add the card.
  useEffect(() => {
    try {
      const pending = localStorage.getItem(PENDING_CLAIM_KEY);
      if (pending) {
        localStorage.removeItem(PENDING_CLAIM_KEY);
        if (UUID_RE.test(pending)) window.location.replace(`/claim/${pending}`);
      }
    } catch { /* storage unavailable */ }
  }, []);

  const fetchGearItems = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('gear_items')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching gear from Supabase:', error);
    } else if (data) {
      setItems(data.map(formatGearRow));
    }
    setLoading(false);
  };

  // Keep the last trip (plan, inputs, packed ticks) on this device so the
  // checklist is still there when it's time to pack.
  useEffect(() => {
    if (!currentPlan) return;
    try {
      localStorage.setItem(tripStorageKey, JSON.stringify({
        plan: currentPlan,
        location: tripLocation,
        species: tripSpeciesInput,
        conditions: tripConditions,
        checked: packChecked,
        addedGaps: addedGapItems,
        hidden: hiddenPackItems,
        custom: customPackItems,
        packId: savedPackId ?? undefined,
      }));
    } catch {
      // Non-essential; ignore quota/privacy-mode errors.
    }
  }, [tripStorageKey, currentPlan, tripLocation, tripSpeciesInput, tripConditions, packChecked, addedGapItems, hiddenPackItems, customPackItems, savedPackId]);

  // Record completed tip steps on the account, so done tips stay away next visit.
  const tipsDoneKey = [
    !loading && items.some(i => !i.is_ghost) ? 'add' : '',
    tipSwiped ? 'swipe' : '',
    !loading && items.some(i => i.is_favorite || i.is_ghost) ? 'star' : '',
    currentPlan ? 'plan' : '',
    listShared ? 'restock' : '',
  ].filter(Boolean).join(',');
  useEffect(() => {
    if (!tipsDoneKey) return;
    const done = tipsDoneKey.split(',') as OnboardingStepId[];
    const fresh = done.filter(id => !savedCompletedRef.current.includes(id));
    if (fresh.length === 0) return;
    savedCompletedRef.current = [...savedCompletedRef.current, ...fresh];
    supabase.auth.updateUser({ data: { onboarding: { ...readOnboarding(session.user.user_metadata), completed: savedCompletedRef.current } } })
      .then(({ error }) => { if (error) console.error('Failed to save tips progress:', error); });
  }, [tipsDoneKey, session.user.user_metadata]);

  // If the saved list was deleted on the pack lists page, forget the link.
  useEffect(() => {
    if (!savedPackId) return;
    supabase.from('pack_lists').select('id').eq('id', savedPackId).maybeSingle()
      .then(({ data, error }) => { if (!error && !data) setSavedPackId(null); });
  }, [savedPackId]);

  // Once saved, ticks and added gaps also sync to the saved pack list (debounced).
  useEffect(() => {
    if (!savedPackId) return;
    const t = setTimeout(() => {
      supabase.from('pack_lists')
        .update({ checked: packChecked, added_gaps: addedGapItems, hidden_items: hiddenPackItems, custom_items: customPackItems })
        .eq('id', savedPackId)
        .then(({ error }) => { if (error) console.error('Failed to sync pack list:', error); });
    }, 600);
    return () => clearTimeout(t);
  }, [savedPackId, packChecked, addedGapItems, hiddenPackItems, customPackItems]);

  const removePackEntry = (entry: PackEntry) => {
    if (entry.custom) setCustomPackItems(prev => prev.filter(c => c.id !== entry.id));
    else setHiddenPackItems(prev => (prev.includes(entry.id) ? prev : [...prev, entry.id]));
    setPackChecked(prev => prev.filter(id => id !== entry.id));
  };

  const restorePackEntry = (entry: PackEntry) => {
    if (entry.custom) {
      setCustomPackItems(prev => (prev.some(c => c.id === entry.id)
        ? prev
        : [...prev, { id: entry.id, name: entry.name, ...(entry.gearId ? { gearId: entry.gearId } : {}) }]));
    }
    else setHiddenPackItems(prev => prev.filter(id => id !== entry.id));
  };

  const addCustomPackItem = (name: string) => {
    setCustomPackItems(prev => [...prev, newCustomItem(name)]);
  };

  const addPackItemsFromInventory = (gearIds: string[]) => {
    const next = applyInventoryAdds(currentPlan, items, hiddenPackItems, customPackItems, gearIds);
    setHiddenPackItems(next.hidden);
    setCustomPackItems(next.custom);
  };

  const handleReAddGap = async (gapName: string) => {
    if (!currentPlan || reAddingGap) return;
    setReAddingGap(gapName);
    const result = await addGapsToRestock({
      userId: session.user.id,
      plan: currentPlan,
      addedGaps: addedGapItems,
      items,
      location: tripLocation,
      species: splitSpecies(tripSpeciesInput),
      only: [gapName],
    });
    setReAddingGap(null);
    if (result.error) {
      alert(`Couldn't add it back to your restock list: ${result.error}`);
      return;
    }
    if (result.inserted.length) setItems(prev => [...result.inserted, ...prev]);
  };

  const handleSavePackList = async (title: string, tripDate: string) => {
    if (!currentPlan || isSavingPack) return;
    setIsSavingPack(true);
    const species = splitSpecies(tripSpeciesInput);
    const { data, error } = await supabase.from('pack_lists').insert({
      user_id: session.user.id,
      title: title.trim() || defaultPackTitle(species, tripLocation),
      location: tripLocation,
      species,
      conditions: tripConditions,
      trip_date: tripDate || null,
      plan: currentPlan,
      checked: packChecked,
      added_gaps: addedGapItems,
      hidden_items: hiddenPackItems,
      custom_items: customPackItems,
    }).select().single();
    setIsSavingPack(false);
    if (error || !data) {
      console.error('Failed to save pack list:', error);
      alert(`Couldn't save the pack list: ${error?.message ?? 'unknown error'}`);
      return;
    }
    setSavedPackId(formatPackRow(data).id);
  };

  const togglePacked = (id: string) => {
    setPackChecked(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const handleAddGapsToRestock = async () => {
    if (!currentPlan || isAddingGaps) return;
    setIsAddingGaps(true);
    const result = await addGapsToRestock({
      userId: session.user.id,
      plan: currentPlan,
      addedGaps: addedGapItems,
      items,
      location: tripLocation,
      species: splitSpecies(tripSpeciesInput),
    });
    setIsAddingGaps(false);
    if (result.error) {
      console.error('Failed to add gaps to restock list:', result.error);
      alert(`Couldn't add to your restock list: ${result.error}`);
      return;
    }
    if (result.inserted.length) setItems(prev => [...result.inserted, ...prev]);
    if (result.newlyAdded.length) setAddedGapItems(prev => [...prev, ...result.newlyAdded]);
  };

  const handleGenerateTripPlan = async () => {
    setIsGeneratingPlan(true);
    setCurrentPlan(null);
    setTripPlannerError(null);
    setPackChecked([]);
    setAddedGapItems([]);
    setSavedPackId(null);
    setHiddenPackItems([]);
    setCustomPackItems([]);

    const speciesArray = tripSpeciesInput
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    try {
      const res = await fetch('/api/plan-trip', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          location: tripLocation,
          targetSpecies: speciesArray,
          conditions: tripConditions,
          inventory: items
        })
      });

      const result = await res.json();
      if (res.ok && result.success && result.plan) {
        setCurrentPlan(normalizePlan(result.plan));
      } else {
        setTripPlannerError(result.error || 'Failed to generate trip loadout. Please try again in a moment.');
      }
    } catch (err) {
      console.error('Failed to generate trip plan:', err);
      setTripPlannerError('Network error generating loadout plan.');
    }
    setIsGeneratingPlan(false);
  };

  const handleSort = (field: 'name' | 'type' | 'brand') => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const toggleFavorite = async (id: string, currentStatus: boolean) => {
    setItems(items.map(item => 
      item.id === id ? { ...item, is_favorite: !currentStatus } : item
    ));

    const { error } = await supabase
      .from('gear_items')
      .update({ is_favorite: !currentStatus })
      .eq('id', id);

    if (error) {
      console.error('Failed to update favorite status:', error);
      fetchGearItems();
    }
  };

  const toggleGhost = async (id: string, currentStatus: boolean, opts?: { withUndo?: boolean }) => {
    setItems(prev => prev.map(item => 
      item.id === id ? { ...item, is_ghost: !currentStatus } : item
    ));

    if (opts?.withUndo) {
      const target = items.find(item => item.id === id);
      setUndoToast({ id, name: target ? `${target.brand} ${target.name}`.trim() : 'Item', nowGhost: !currentStatus });
    }

    const { error } = await supabase
      .from('gear_items')
      .update({ is_ghost: !currentStatus })
      .eq('id', id);

    if (error) {
      console.error('Failed to update ghost status:', error);
      fetchGearItems();
    }
  };

  const confirmPermanentDelete = async () => {
    if (!itemToDelete) return;
    setIsDeleting(true);

    const { error } = await supabase
      .from('gear_items')
      .delete()
      .eq('id', itemToDelete.id);

    if (error) {
      console.error('Failed to delete item from Supabase:', error);
      alert('Could not delete item. Check Supabase RLS delete permissions.');
    } else {
      setItems(items.filter(item => item.id !== itemToDelete.id));
      setItemToDelete(null);
    }
    setIsDeleting(false);
  };

  // Restock "Remove": trip-plan suggestions have nothing worth keeping, so they
  // go straight away; real gear goes through the usual delete confirmation.
  const removeFromRestock = async (item: GearItem) => {
    if (!item.notes?.startsWith(SUGGESTED_NOTE_PREFIX)) {
      setItemToDelete(item);
      return;
    }
    setItems(prev => prev.filter(i => i.id !== item.id));
    const { error } = await supabase.from('gear_items').delete().eq('id', item.id);
    if (error) {
      console.error('Failed to remove restock item:', error);
      alert(`Couldn't remove it from your restock list: ${error.message}`);
      fetchGearItems();
    }
  };

  const openNotesEditor = (item: GearItem) => {
    setItemToEditNotes(item);
    setEditedNotes(item.notes || '');
  };

  const saveUpdatedNotes = async () => {
    if (!itemToEditNotes) return;
    setIsSavingNotes(true);

    const { error } = await supabase
      .from('gear_items')
      .update({ notes: editedNotes })
      .eq('id', itemToEditNotes.id);

    if (error) {
      console.error('Failed to update notes:', error);
      alert('Could not update notes.');
    } else {
      setItems(items.map(item => 
        item.id === itemToEditNotes.id ? { ...item, notes: editedNotes } : item
      ));
      setItemToEditNotes(null);
    }
    setIsSavingNotes(false);
  };

  const openSpecsEditor = (item: GearItem) => {
    setItemToEditSpecs(item);
    setEditedSpecs({
      brand: item.brand,
      name: item.name,
      color: item.color,
      depth: item.depth || '',
      type: item.type === 'Hardbody Suspending' ? 'Hardbody' : item.type,
      species: item.species.join(', '),
      environment_tags: item.environment_tags || []
    });
  };

  const toggleModalEnvTag = (tag: string) => {
    setEditedSpecs(prev => {
      const exists = prev.environment_tags.includes(tag);
      return {
        ...prev,
        environment_tags: exists 
          ? prev.environment_tags.filter(t => t !== tag)
          : [...prev.environment_tags, tag]
      };
    });
  };

  const toggleAddFormEnvTag = (tag: string) => {
    setFormData(prev => {
      const exists = prev.environment_tags.includes(tag);
      return {
        ...prev,
        environment_tags: exists 
          ? prev.environment_tags.filter(t => t !== tag)
          : [...prev.environment_tags, tag]
      };
    });
  };

  const saveUpdatedSpecs = async () => {
    if (!itemToEditSpecs) return;
    setIsSavingSpecs(true);

    const speciesArray = editedSpecs.species
      ? editedSpecs.species.split(',').map(s => s.trim())
      : ['General'];

    const updatedData = {
      brand: editedSpecs.brand,
      name: editedSpecs.name,
      color: editedSpecs.color,
      depth: editedSpecs.depth,
      type: editedSpecs.type,
      species: speciesArray,
      environment_tags: editedSpecs.environment_tags
    };

    const { error } = await supabase
      .from('gear_items')
      .update(updatedData)
      .eq('id', itemToEditSpecs.id);

    if (error) {
      console.error('Failed to update specs:', error);
      alert('Could not update specs.');
    } else {
      setItems(items.map(item => 
        item.id === itemToEditSpecs.id ? { ...item, ...updatedData } : item
      ));
      setItemToEditSpecs(null);
    }
    setIsSavingSpecs(false);
  };

  const openPhotosEditor = (item: GearItem) => {
    setItemToEditPhotos(item);
    setModalPhotos((item.image_urls && item.image_urls.length > 0 ? [...item.image_urls] : [item.image_url]).filter(Boolean));
  };

  const handleModalPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    e.target.value = '';

    const url = await uploadNewPhoto(file);
    if (!url) {
      alert('Image upload failed. Please try again.');
      setIsUploading(false);
      return;
    }
    setModalPhotos(prev => [...prev, url]);
    setIsUploading(false);
  };

  const removeModalPhoto = (indexToRemove: number) => {
    if (modalPhotos.length <= 1) {
      alert('Items must keep at least 1 photo.');
      return;
    }
    setModalPhotos(prev => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const pinModalHero = (indexToPin: number) => {
    setModalPhotos(prev => {
      const selected = prev[indexToPin];
      const remaining = prev.filter((_, idx) => idx !== indexToPin);
      return [selected, ...remaining];
    });
  };

  const saveUpdatedPhotos = async () => {
    if (!itemToEditPhotos || modalPhotos.length === 0) return;
    setIsSavingPhotos(true);

    const fallbackCover = modalPhotos[0];

    const { error } = await supabase
      .from('gear_items')
      .update({
        image_url: fallbackCover,
        image_urls: modalPhotos
      })
      .eq('id', itemToEditPhotos.id);

    if (error) {
      console.error('Failed to update photos:', error);
      alert('Could not update item photos.');
    } else {
      setItems(items.map(item => 
        item.id === itemToEditPhotos.id 
          ? { ...item, image_url: fallbackCover, image_urls: modalPhotos } 
          : item
      ));
      setItemToEditPhotos(null);
    }
    setIsSavingPhotos(false);
  };

  const copyText = async (text: string) => {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    document.execCommand('copy');
    document.body.removeChild(textArea);
  };

  /**
   * Share the restock list: saves a snapshot and shares a tackleboxiq.com/list/<id>
   * link (plus the plain list). Amazon links live on that page, never in the
   * shared text, because Associates links aren't allowed in emails or texts.
   */
  const handleShareRestockList = async (nameOverride?: string) => {
    if (restockItems.length === 0 || isSharingList) return;
    const name = (nameOverride || firstName).trim();
    if (!name) {
      setNamePrompt('share');
      return;
    }
    setIsSharingList(true);
    const title = `${name}'s restock list`;

    const snapshot = restockItems.map(item => ({
      brand: item.brand || '',
      name: item.name,
      detail: [item.color, item.depth && item.depth !== 'N/A' ? item.depth : ''].filter(Boolean).join(' · ') || (item.brand ? '' : item.type),
    }));
    const listText = snapshot
      .map((item, index) => `${index + 1}. ${item.brand ? `${item.brand} ` : ''}${item.name}`)
      .join('\n');

    const { data, error } = await supabase
      .from('shared_lists')
      .insert({ user_id: session.user.id, kind: 'restock', title, items: snapshot })
      .select('id')
      .single();

    if (error || !data) {
      console.error('Failed to create share link:', error);
      // Fall back to the plain list so the user isn't left empty-handed.
      try { await copyText(`${title}:\n${listText}`); } catch { /* ignore */ }
      alert("Couldn't create a share link just now, so the plain list was copied instead.");
      setIsSharingList(false);
      return;
    }

    const url = `${window.location.origin}/list/${data.id}`;
    const message = `${title} on Tacklebox IQ`;
    try {
      if (!listShared) { setListShared(true); saveOnboarding({ shared: true }); }
      if (typeof navigator.share === 'function') {
        await navigator.share({ title, text: message, url });
      } else {
        await copyText(`${message}: ${url}`);
        setCopiedToClipboard(true);
        setTimeout(() => setCopiedToClipboard(false), 3000);
      }
    } catch (err) {
      // Closing the share sheet isn't an error.
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        console.error('Failed to share restock list:', err);
        alert('Could not share automatically. Check your browser permissions.');
      }
    }
    setIsSharingList(false);
  };

  /** Replaces one photo URL on whichever item owns it, in the database, the grid and the open viewer. */
  const swapPhoto = async (oldUrl: string, newUrl: string): Promise<boolean> => {
    const item = items.find((i) => (i.image_urls || []).includes(oldUrl) || i.image_url === oldUrl);
    if (!item) return false;
    const urls = (item.image_urls?.length ? item.image_urls : [item.image_url]).map((u) => (u === oldUrl ? newUrl : u));
    const cover = item.image_url === oldUrl || !item.image_url ? urls[0] : item.image_url;
    const { error } = await supabase.from('gear_items').update({ image_url: cover, image_urls: urls }).eq('id', item.id);
    if (error) {
      console.error('Failed to update photos:', error);
      return false;
    }
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, image_url: cover, image_urls: urls } : i)));
    setZoom((z) => (z ? { ...z, images: z.images.map((u) => (u === oldUrl ? newUrl : u)) } : z));
    return true;
  };

  /** Enhance in the photo viewer: upload the corrected copy and use it in place of the original. */
  const handleSaveEnhanced = async (originalUrl: string, blob: Blob): Promise<boolean> => {
    // Re-enhancing an enhanced copy still points back to the true original.
    const trueOriginal = originalOfEnhanced(originalUrl) || originalUrl;
    const path = enhancedPath(session.user.id, trueOriginal);
    const { error } = await supabase.storage.from('tackle-vault-images').upload(path, blob, { contentType: 'image/jpeg' });
    if (error) {
      console.error('Failed to upload enhanced photo:', error);
      return false;
    }
    const newUrl = supabase.storage.from('tackle-vault-images').getPublicUrl(path).data.publicUrl;
    const ok = await swapPhoto(originalUrl, newUrl);
    // Replacing an earlier enhanced copy: tidy the old file away (best effort).
    if (ok && originalOfEnhanced(originalUrl)) {
      const oldPath = storagePathOf(originalUrl, 'tackle-vault-images');
      if (oldPath?.startsWith(`${session.user.id}/`)) supabase.storage.from('tackle-vault-images').remove([oldPath]);
    }
    return ok;
  };

  /** Revert in the photo viewer: put the original back and delete the enhanced copy. */
  const handleRevertEnhanced = async (enhancedUrl: string): Promise<boolean> => {
    const original = originalOfEnhanced(enhancedUrl);
    if (!original) return false;
    const ok = await swapPhoto(enhancedUrl, original);
    if (ok) {
      const path = storagePathOf(enhancedUrl, 'tackle-vault-images');
      if (path?.startsWith(`${session.user.id}/`)) supabase.storage.from('tackle-vault-images').remove([path]);
    }
    return ok;
  };

  /** Saves an item's kept tips (optimistic; rolls back if the save fails). */
  const saveTips = async (item: GearItem, tips: ItemTip[]) => {
    const previous = item.tips || [];
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, tips } : i)));
    const { error } = await supabase.from('gear_items').update({ tips }).eq('id', item.id);
    if (error) {
      console.error('Failed to save tips:', error);
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, tips: previous } : i)));
      setTipsError({ id: item.id, message: "Couldn't save the tips. Please try again." });
      return false;
    }
    return true;
  };

  const handleGetTips = async (item: GearItem) => {
    if (tipsLoadingId) return;
    setTipsLoadingId(item.id);
    setTipsError(null);
    const existing = item.tips || [];
    try {
      const res = await fetch('/api/item-tips', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          item: {
            brand: item.brand, name: item.name, type: item.type, color: item.color, depth: item.depth,
            species: item.species, environment_tags: item.environment_tags,
            // Trip-planner placeholders say nothing about the item itself.
            notes: item.notes?.startsWith(SUGGESTED_NOTE_PREFIX) ? '' : item.notes,
          },
          avoid: existing.map((t) => `${t.title}: ${t.tip}`),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setTipsError({ id: item.id, message: data?.error || 'Could not get tips just now. Please try again.' });
      } else {
        const fresh: ItemTip[] = (data.tips as { title: string; tip: string }[]).map((t) => ({
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          title: t.title,
          tip: t.tip,
        }));
        await saveTips(item, [...existing, ...fresh]);
      }
    } catch (err) {
      console.error('Item tips failed:', err);
      setTipsError({ id: item.id, message: 'Could not reach the AI guide. Check your connection and try again.' });
    }
    setTipsLoadingId(null);
  };

  const handleDeleteTip = (item: GearItem, tipId: string) => {
    setTipsError(null);
    saveTips(item, (item.tips || []).filter((t) => t.id !== tipId));
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Show the phone "back to top" button once the user has scrolled a screen or so.
  const [showBackToTop, setShowBackToTop] = useState(false);
  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 500);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleCategoryClick = (categoryType: string) => {
    showCards();
    if (activeCategoryFilter === categoryType) {
      setActiveCategoryFilter(null);
    } else {
      setActiveCategoryFilter(categoryType);
      scrollToSection('my-gear-section');
    }
  };

  const handleBrandClick = (brandName: string) => {
    showCards();
    if (activeBrandFilter === brandName) {
      setActiveBrandFilter(null);
    } else {
      setActiveBrandFilter(brandName);
      scrollToSection('my-gear-section');
    }
  };

  /**
   * Compresses and uploads a new photo. With auto-enhance on, a flat or dark
   * shot is corrected first; the original is uploaded alongside so Revert in
   * the photo viewer still works. Returns the URL to use, or null on failure.
   */
  const uploadNewPhoto = async (file: File): Promise<string | null> => {
    const compressedBlob = await compressImageCrisp(file);
    const fileExt = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const filePath = `${session.user.id}/${Date.now()}-${Math.random().toString(36).substring(2)}.${fileExt}`;
    const bucket = supabase.storage.from('tackle-vault-images');
    const originalUrl = bucket.getPublicUrl(filePath).data.publicUrl;

    let enhanced: Blob | null = null;
    if (autoEnhance) {
      const local = URL.createObjectURL(compressedBlob);
      try {
        enhanced = await enhanceImage(local, { onlyIfNeeded: true });
      } catch (err) {
        console.warn('Auto-enhance skipped:', err);
      } finally {
        URL.revokeObjectURL(local);
      }
    }

    const enhancedFile = enhanced ? enhancedPath(session.user.id, originalUrl) : null;
    const [orig, enh] = await Promise.all([
      bucket.upload(filePath, compressedBlob),
      enhanced && enhancedFile ? bucket.upload(enhancedFile, enhanced, { contentType: 'image/jpeg' }) : Promise.resolve(null),
    ]);
    if (orig.error) {
      console.error('Error uploading image:', orig.error);
      return null;
    }
    if (enh && !enh.error && enhancedFile) {
      setLastUploadEnhanced(true);
      return bucket.getPublicUrl(enhancedFile).data.publicUrl;
    }
    if (enh?.error) console.warn('Enhanced copy failed to upload; using the original:', enh.error);
    setLastUploadEnhanced(false);
    return originalUrl;
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setExtractionError(null);
    e.target.value = '';

    const publicUrl = await uploadNewPhoto(file);
    if (!publicUrl) {
      alert('Image upload failed. Please try again.');
      setIsUploading(false);
      return;
    }

    const updatedUrls = [...formData.image_urls, publicUrl];
    setFormData(prev => ({ ...prev, image_urls: updatedUrls }));
    setIsUploading(false);

    if (updatedUrls.length === 1) {
      extractMetadataFromImage(publicUrl);
    }
  };

  const removeImage = (indexToRemove: number) => {
    setFormData(prev => ({
      ...prev,
      image_urls: prev.image_urls.filter((_, idx) => idx !== indexToRemove)
    }));
  };

  const pinAsHero = (indexToPin: number) => {
    setFormData(prev => {
      const selectedImage = prev.image_urls[indexToPin];
      const remainingImages = prev.image_urls.filter((_, idx) => idx !== indexToPin);
      return {
        ...prev,
        image_urls: [selectedImage, ...remainingImages]
      };
    });
  };

  const extractMetadataFromImage = async (url: string) => {
    if (!url) return;
    setIsExtracting(true);
    setExtractionError(null);

    try {
      const res = await fetch('/api/extract-gear', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({ imageUrl: url })
      });

      const result = await res.json();

      if (res.ok && result.success && result.data) {
        setFormData(prev => ({
          ...prev,
          brand: result.data.brand || prev.brand,
          name: result.data.name || prev.name,
          color: result.data.color || prev.color,
          depth: result.data.depth || prev.depth,
          type: result.data.type === 'Hardbody Suspending' ? 'Hardbody' : (result.data.type || prev.type),
          species: result.data.species ? result.data.species.join(', ') : prev.species,
          environment_tags: result.data.environment_tags || prev.environment_tags
        }));
      } else {
        const errorMsg = result.error || 'AI Extraction returned no data';
        console.error('AI Extraction Error:', errorMsg);
        setExtractionError(errorMsg);
      }
    } catch (err: any) {
      console.error('AI extraction call failed:', err);
      setExtractionError(err?.message || 'Network error executing AI scan');
    }
    setIsExtracting(false);
  };

  const handleAddLure = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.brand || !formData.color) return;

    setIsSubmitting(true);
    const speciesArray = formData.species
      ? formData.species.split(',').map(s => s.trim())
      : ['General'];

    // No photo? Save none: cards show the tackle-box placeholder instead of a stock image.
    const fallbackImage = formData.image_urls[0] || '';
    const finalImageUrls = formData.image_urls;

    const newItem = {
      user_id: session.user.id,
      name: formData.name,
      brand: formData.brand,
      type: formData.type,
      depth: formData.depth || '',
      color: formData.color,
      is_favorite: false,
      is_ghost: false,
      image_url: fallbackImage,
      image_urls: finalImageUrls,
      notes: formData.notes || '',
      species: speciesArray,
      environment_tags: formData.environment_tags
    };

    const { data, error } = await supabase
      .from('gear_items')
      .insert([newItem])
      .select();

    if (error) {
      console.error('Error inserting new lure:', error);
      alert(`Failed to add lure: ${error.message}`);
    } else if (data && data[0]) {
      const insertedItem = formatGearRow(data[0]);

      setItems([insertedItem, ...items]);
      setFormData({
        name: '',
        brand: '',
        type: 'Hardbody',
        depth: '',
        color: '',
        species: '',
        notes: '',
        image_urls: [],
        environment_tags: []
      });
      setIsAddModalOpen(false);
    }

    setIsSubmitting(false);
  };

  const matchesSearch = (item: GearItem) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    const nameMatch = item.name.toLowerCase().includes(q);
    const brandMatch = item.brand.toLowerCase().includes(q);
    const colorMatch = item.color.toLowerCase().includes(q);
    const typeMatch = item.type.toLowerCase().includes(q);
    const depthMatch = (item.depth || '').toLowerCase().includes(q);
    const speciesMatch = item.species.some(s => s.toLowerCase().includes(q));
    const envMatch = item.environment_tags?.some(e => e.toLowerCase().includes(q));
    return nameMatch || brandMatch || colorMatch || typeMatch || depthMatch || speciesMatch || envMatch;
  };

  const allGhostCount = items.filter(item => item.is_ghost).length;
  const allFavCount = items.filter(item => item.is_favorite && !item.is_ghost).length;
  const showFavSection = pillFilter === 'all' || pillFilter === 'favs';
  const showMyGearSection = pillFilter === 'all' || pillFilter === 'gifted';
  const allGiftedCount = items.filter(item => item.gifted_from && !item.is_ghost).length;
  const showGhostSection = pillFilter === 'all' || pillFilter === 'replace';

  const ghostItems = items.filter(item => item.is_ghost && matchesSearch(item));
  // The restock section always shows the whole list (search only filters the gear grid).
  const restockItems = items.filter(item => item.is_ghost);
  const favoriteItems = items.filter(item => item.is_favorite && !item.is_ghost && matchesSearch(item));
  // The Gifted pill reuses the My gear section, showing every gifted card (favourites too).
  const baseMyGearItems = pillFilter === 'gifted'
    ? items.filter(item => item.gifted_from && !item.is_ghost)
    : items.filter(item => !item.is_favorite && !item.is_ghost);

  const myGearItems = baseMyGearItems.filter(item => {
    const matchesCategory = activeCategoryFilter ? item.type === activeCategoryFilter : true;
    const matchesBrand = activeBrandFilter ? item.brand === activeBrandFilter : true;
    const matchesEnv = activeEnvFilter 
      ? item.environment_tags?.includes(activeEnvFilter) 
      : true;
    return matchesCategory && matchesBrand && matchesEnv && matchesSearch(item);
  });

  const matchesPill = (item: GearItem) =>
    pillFilter === 'favs' ? item.is_favorite && !item.is_ghost
    : pillFilter === 'replace' ? item.is_ghost
    : pillFilter === 'gifted' ? !!item.gifted_from && !item.is_ghost
    : true;

  const sortedListItems = items.filter(item => matchesPill(item) && matchesSearch(item)).sort((a, b) => {
    let valA = '';
    let valB = '';

    if (sortField === 'name') {
      valA = `${a.brand} ${a.name}`.toLowerCase();
      valB = `${b.brand} ${b.name}`.toLowerCase();
    } else if (sortField === 'brand') {
      valA = a.brand.toLowerCase();
      valB = b.brand.toLowerCase();
    } else if (sortField === 'type') {
      valA = a.type.toLowerCase();
      valB = b.type.toLowerCase();
    }

    if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
    if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
    return 0;
  });

  const ownedGearCount = items.filter(i => !i.is_ghost).length;
  const tipsDone = new Set<OnboardingStepId>([
    ...(ownedGearCount > 0 ? ['add' as const] : []),
    ...(tipSwiped ? ['swipe' as const] : []),
    ...(items.some(i => i.is_favorite || i.is_ghost) ? ['star' as const] : []),
    ...(currentPlan ? ['plan' as const] : []),
    ...(listShared ? ['restock' as const] : []),
  ]);
  const tipsEligible = tipsForced || tipsShowAllNow || ownedGearCount === 0 || accountAgeDays < 14;
  const visibleTipIds: OnboardingStepId[] = loading || tipsHidden || !tipsEligible
    ? []
    : ONBOARDING_STEP_IDS.filter(id =>
        !tipsDismissed.includes(id) && (tipsShowAllNow || !onboardingAtLoad.completed.includes(id)));

  const packEntries = buildPackEntries(currentPlan, items, { hidden: hiddenPackItems, custom: customPackItems });
  const packCheckedSet = new Set(packChecked.filter(id => packEntries.some(e => e.id === id)));
  const planGaps = buildPackGaps(currentPlan, addedGapItems, items, loading);
  const gapsLeftToAdd = planGaps.filter(g => g.status === 'pending').length;

  // Item details and Add gear cover the page under the header, so the header and bottom bar stay in
  // reach. Anything tapped there closes the sheet first.
  const sheetOpen = !!detailItem || isAddModalOpen;
  const closeSheets = () => { setDetailItemId(null); setIsAddModalOpen(false); };
  const openAddGear = () => { setExtractionError(null); setIsAddModalOpen(true); };
  const togglePlan = () => {
    closeSheets();
    if (navKey === 'plan') { goHome(); return; }
    setTripPlannerError(null);
    setIsTripPlannerOpen(true);
  };
  const togglePacks = () => { closeSheets(); if (navKey === 'packs') goHome(); else goTo('/packs'); };
  const toggleRestock = () => { closeSheets(); setIsRestockOpen(navKey !== 'restock'); };

  const renderCard = (item: GearItem) => (
    <GearCard
      key={item.id}
      item={item}
      single={isSingle}
      onEditPhotos={openPhotosEditor}
      onToggleFavorite={toggleFavorite}
      onZoomImage={openZoom}
      onOpenDetails={(it) => setDetailItemId(it.id)}
    >
      {isSingle && (
        <CardTagFooter
          item={item}
          activeCategory={activeCategoryFilter}
          activeLocation={activeEnvFilter}
          onCategory={handleCategoryClick}
          onLocation={(env) => {
            setActiveEnvFilter(activeEnvFilter === env ? null : env);
            if (activeEnvFilter !== env) scrollToSection('my-gear-section');
          }}
        />
      )}
    </GearCard>
  );

  return (
    <div className="min-h-screen max-sm:pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <header className="t-top">
        <div className="t-wrap">
          <div className="t-toprow">
            <button
              onClick={() => {
                closeSheets();
                showCards();
                setSearchQuery('');
                setPillFilter('all');
                setActiveCategoryFilter(null);
                setActiveBrandFilter(null);
                setActiveEnvFilter(null);
                scrollToTop();
              }}
              className="min-h-11 text-left"
              title="Show all my gear"
            >
              {section === 'gear' ? <h1><Wordmark /></h1> : <Wordmark />}
            </button>

            <div className="flex items-center gap-1 shrink-0">
              {section === 'gear' && !sheetOpen && (
                <div className="t-views" role="group" aria-label="View">
                  {([
                    { mode: 'single', label: 'Single column view', icon: <RectangleVertical /> },
                    { mode: 'grid', label: 'Two-column grid view', icon: <LayoutGrid /> },
                    { mode: 'list', label: 'List view', icon: <List /> },
                  ] as const).map(({ mode, label, icon }) => (
                    <button
                      key={mode}
                      onClick={() => {
                        setViewMode(mode);
                        if (mode !== 'list' && window.matchMedia('(max-width: 639px)').matches) setPillFilter('all');
                      }}
                      aria-pressed={viewMode === mode}
                      title={label}
                      aria-label={label}
                    >
                      {icon}
                    </button>
                  ))}
                </div>
              )}
              <button
                onClick={() => supabase.auth.signOut()}
                className="t-iconbtn"
                title={`Sign out (${session.user.email ?? ''})`}
                aria-label="Sign out"
              >
                <LogOut />
              </button>
            </div>
          </div>

          {/* Command row: search + the three main actions (phones use the bottom bar instead) */}
          <div className="t-cmd max-sm:hidden">
            <div className="t-find">
              <Search />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => { closeSheets(); setSearchQuery(e.target.value); if (section !== 'gear') goHome(); }}
                placeholder="Search…"
                aria-label="Search gear by name, brand, species, specs, colour or location"
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} className="t-iconbtn" aria-label="Clear search"><X /></button>
              )}
            </div>
            <button onClick={togglePlan} aria-current={navKey === 'plan' ? 'page' : undefined} className="t-cmdbtn" title="AI trip planner">
              <MapPin className="max-[767px]:hidden" /> Plan trip
            </button>
            <button onClick={togglePacks} aria-current={navKey === 'packs' ? 'page' : undefined} className="t-cmdbtn" title="My pack lists">
              <ListChecks className="max-[767px]:hidden" /> Pack lists
            </button>
            <button
              onClick={toggleRestock}
              aria-current={navKey === 'restock' ? 'page' : undefined}
              className="t-cmdbtn"
              title="Restock list"
              aria-label={`Restock list (${allGhostCount})`}
            >
              <ShoppingBag className="max-[767px]:hidden" /> Restock
              {allGhostCount > 0 && <span className="t-badge">{allGhostCount}</span>}
            </button>
          </div>
        </div>
      </header>

      {section === 'gear' ? (
      <main className="t-wrap pt-1">

        {/* Phones: pills only in list view (the card views already show favourites / restock sections). */}
        <div className={`t-pills ${cardView ? 'max-sm:hidden' : ''}`} role="group" aria-label="Filter">
          {([
            { key: 'all', label: 'All', count: items.length },
            { key: 'favs', label: 'Favourites', count: allFavCount },
            { key: 'replace', label: 'To replace', count: allGhostCount },
            ...(allGiftedCount > 0 ? [{ key: 'gifted', label: 'Gifted', count: allGiftedCount }] as const : []),
          ] as const).map((pill) => (
            <button
              key={pill.key}
              onClick={() => { setPillFilter(pill.key); scrollToTop(); }}
              aria-pressed={pillFilter === pill.key}
              aria-label={`${pill.label} (${pill.count})`}
            >
              {pill.label} <span className="t-n">{pill.count}</span>
            </button>
          ))}
        </div>

        {loading ? (
          <div className="t-empty"><Loader2 className="animate-spin" /> Loading your gear…</div>
        ) : (
          <>
            {cardView && (
              <div>
                <OnboardingCards
                  visibleIds={visibleTipIds}
                  doneIds={tipsDone}
                  onAction={(id) => {
                    if (id === 'add') openAddGear();
                    if (id === 'plan') { setTripPlannerError(null); setIsTripPlannerOpen(true); }
                    if (id === 'restock') setIsRestockOpen(true);
                  }}
                  onDismiss={(id) => {
                    const next = [...tipsDismissed, id];
                    setTipsDismissed(next);
                    saveOnboarding({ dismissed: next });
                  }}
                  onHideAll={() => { setTipsHidden(true); setTipsForced(false); setTipsShowAllNow(false); saveOnboarding({ hidden: true, force: false }); }}
                  onSwiped={() => { if (!tipSwiped) { setTipSwiped(true); saveOnboarding({ swiped: true }); } }}
                />

                {showFavSection && favoriteItems.length > 0 && (
                  <section id="favourites-section" className="t-box scroll-mt-36">
                    <div className="t-sh"><h2 className="t-h2">Favourites <span className="t-n">{favoriteItems.length}</span></h2></div>
                    <div className={`t-cards t-favs ${isSingle ? 'single' : ''}`}>{favoriteItems.map(renderCard)}</div>
                  </section>
                )}

                {showMyGearSection && baseMyGearItems.length > 0 && (
                  <section id="my-gear-section" className="t-box scroll-mt-36">
                    <div className="t-sh">
                      <h2 className="t-h2 mr-2">{pillFilter === 'gifted' ? 'Gifted' : 'My gear'} <span className="t-n">{myGearItems.length}</span></h2>
                      {([
                        ['Category', activeCategoryFilter, setActiveCategoryFilter],
                        ['Brand', activeBrandFilter, setActiveBrandFilter],
                        ['Location', activeEnvFilter, setActiveEnvFilter],
                      ] as const).map(([label, value, clear]) => value && (
                        <button key={label} onClick={() => clear(null)} aria-label={`Clear ${label.toLowerCase()} filter: ${value}`} className="t-chip sm:-my-1.5 text-[15px]">
                          {label}: {value} <X />
                        </button>
                      ))}
                    </div>
                    <div className={`t-cards ${isSingle ? 'single' : ''}`}>{myGearItems.map(renderCard)}</div>
                  </section>
                )}

                {showGhostSection && ghostItems.length > 0 && (
                  <section id="to-replace-section" className="t-box scroll-mt-36">
                    <div className="t-sh"><h2 className="t-h2">Items to replace <span className="t-n">{ghostItems.length}</span></h2></div>
                    <div className={`t-cards ${isSingle ? 'single' : ''}`}>
                      {ghostItems.map((item) => {
                        const photo = item.image_urls?.[0] || item.image_url;
                        return (
                          <article key={item.id} className="t-card">
                            <div className="t-pic">
                              <div className="t-ph">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                {photo ? <img src={photo} alt={item.name} /> : <GearPlaceholder />}
                              </div>
                              <button
                                onClick={() => setItemToDelete(item)}
                                className="t-float top-1.5 left-1.5"
                                title="Delete permanently"
                                aria-label={`Delete ${item.name} permanently`}
                              >
                                <Trash2 />
                              </button>
                              <span className="t-flag">{item.notes?.startsWith(SUGGESTED_NOTE_PREFIX) ? 'To buy' : 'Needs replacing'}</span>
                              <h3 className="t-cut t-name"><span className="clamp">{item.name}</span></h3>
                            </div>
                            <div className="t-cap !pr-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="min-w-0">{item.brand}</span>
                                {item.depth && item.depth !== 'N/A' && <span className="spec text-right">{item.depth}</span>}
                              </div>
                              <p>{item.color}</p>
                              <p>{item.type}</p>
                            </div>
                            <button onClick={() => toggleGhost(item.id, item.is_ghost)} className="t-btn2 w-full mt-2" aria-label={`Mark ${item.name} as replaced`}>
                              Replaced
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            )}

            {cardView && pillFilter !== 'all' && (pillFilter === 'favs' ? favoriteItems.length === 0 : pillFilter === 'gifted' ? myGearItems.length === 0 : ghostItems.length === 0) && (
              <div className="t-box t-empty">
                {searchQuery.trim()
                  ? 'Nothing here matches your search.'
                  : pillFilter === 'favs'
                    ? 'No favourites yet. Tap the star on any card to add one.'
                    : pillFilter === 'gifted'
                    ? 'No gifted gear yet.'
                    : 'Nothing to replace. Tap Replace it in an item’s details when you lose a lure.'}
              </div>
            )}

            {viewMode === 'list' && (
              <div className="t-box">
                <table className="t-list">
                  <thead>
                    <tr>
                      {([['name', 'Item'], ['type', 'Type']] as const).map(([field, label]) => (
                        <th key={field} aria-sort={sortField === field ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined}>
                          <button onClick={() => handleSort(field)} title={`Sort by ${label.toLowerCase()}`}>
                            {label}{sortField === field && (sortDirection === 'asc' ? ' ↑' : ' ↓')}
                          </button>
                        </th>
                      ))}
                      <th className="wide-only">Specs</th>
                      <th className="wide-only">Colour</th>
                      <th className="wide-only">Status</th>
                      <th className="wide-only"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedListItems.map((item) => {
                      const photo = item.image_urls?.[0] || item.image_url;
                      const spec = item.depth && item.depth !== 'N/A' ? item.depth : '';
                      const status = item.is_ghost ? <span className="t-tag black">Needs replacing</span>
                        : isOnTheWay(item) ? <OnTheWayTag /> : <span>Available</span>;
                      return (
                        <tr key={item.id}>
                          <td>
                            <button className="item" onClick={() => setDetailItemId(item.id)} aria-label={`Details for ${item.name}`}>
                              <span className="t-th">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                {photo ? <img src={photo} alt="" loading="lazy" /> : <GearPlaceholder />}
                              </span>
                              <span className="min-w-0 [overflow-wrap:anywhere]">
                                <span className="t-name block">
                                  {item.is_favorite && <Star className="inline w-4 h-4 mr-1 -mt-1 fill-current" aria-label="Favourite" />}
                                  {item.name}
                                </span>
                                {item.brand && <span className="block">{item.brand}</span>}
                                <span className="narrow-only t-mute">{[item.type, spec, item.color].filter(Boolean).join(', ')}</span>
                                <span className="narrow-only">{status}</span>
                                {item.gifted_from && <span className="block mt-0.5"><GiftedTag from={item.gifted_from} /></span>}
                              </span>
                            </button>
                          </td>
                          <td className="wide-only">{item.type}</td>
                          <td className="wide-only">{spec}</td>
                          <td className="wide-only">{item.color}</td>
                          <td className="wide-only">{status}</td>
                          <td>
                            <button onClick={() => setItemToDelete(item)} className="t-iconbtn" title="Delete item" aria-label={`Delete ${item.name}`}>
                              <Trash2 />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-6 flex flex-col items-center gap-2">
              {cardView && visibleTipIds.length === 0 && (
                <button
                  onClick={() => {
                    setTipsHidden(false); setTipsForced(true); setTipsShowAllNow(true); setTipsDismissed([]);
                    saveOnboarding({ hidden: false, force: true, dismissed: [] });
                    scrollToTop();
                  }}
                  className="t-lnk"
                >
                  Show getting-started tips
                </button>
              )}
              <button onClick={scrollToTop} className="t-btn3 !bg-[#eff0ef]"><ArrowUp /> Return to top</button>
            </div>
          </>
        )}

      </main>
      ) : (
      <main className="t-page sm:pt-4">
        {section === 'plan' && (
          <div>
            <SectionHeader
              title="AI trip planner"
              subtitle="Pick your trip; the planner chooses from your tackle box."
              onClose={goHome}
            />
            <div className="t-box !px-3 !pt-5 !pb-3 grid gap-[18px]">
              <label className="t-field">
                <span>Where are you fishing?</span>
                <select id="trip-location" value={tripLocation} onChange={(e) => setTripLocation(e.target.value)} className="t-in big">
                  {PRESET_ENVIRONMENTS.map(env => (
                    <option key={env} value={env}>{env}</option>
                  ))}
                </select>
              </label>
              <label className="t-field">
                <span>What are you targeting?</span>
                <input
                  id="trip-species"
                  type="text"
                  value={tripSpeciesInput}
                  onChange={(e) => setTripSpeciesInput(e.target.value)}
                  placeholder="e.g. Flathead, Bream, Bass"
                  className="t-in big"
                />
              </label>
              <label className="t-field">
                <span>Expected conditions?</span>
                <select id="trip-conditions" value={tripConditions} onChange={(e) => setTripConditions(e.target.value)} className="t-in big">
                  <option value="Overcast / Low Light">Overcast / Low Light (Dawn or Dusk)</option>
                  <option value="Clear Water / Sunny">Clear Water & Bright Sunlight</option>
                  <option value="Dirty / Murky Water">Dirty / Murky Water (Post-Rain)</option>
                  <option value="Deep Water / Heavy Current">Deep Water / Fast Tide & Current</option>
                </select>
              </label>

              {tripPlannerError && (
                <div role="alert" className="t-msg"><AlertTriangle /><span>{tripPlannerError}</span></div>
              )}

              <button onClick={handleGenerateTripPlan} disabled={isGeneratingPlan} className="t-btn w-full">
                {isGeneratingPlan ? <><Loader2 className="animate-spin" /> Gemini is analysing your gear…</> : 'Generate custom loadout'}
              </button>
            </div>

            {/* Generated AI loadout */}
            {currentPlan && (
              <div className="mt-3">
                <div className="t-box !px-[18px] !pt-[18px] !pb-5">
                  <h2 className="t-h3">Tactics</h2>
                  <p className="mt-2 text-[17px] leading-[1.45]">{currentPlan.trip_summary}</p>
                </div>

                <h2 className="t-h3 px-2 pt-[34px] pb-3.5">Top recommendations <span className="t-n">{currentPlan.loadout_highlights.length}</span></h2>
                <ul className="t-box t-recs">
                  {currentPlan.loadout_highlights.map((highlight, idx) => {
                    const gear = items.find(i => i.id === highlight.item_id);
                    if (!gear) return null;
                    const photo = gear.image_urls?.[0] || gear.image_url;
                    return (
                      <li key={idx} className="min-w-0">
                        <div className="t-pic">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <div className="t-ph">{photo ? <img src={photo} alt={gear.name} /> : <GearPlaceholder />}</div>
                          <h3 className="t-cut t-name"><span className="clamp">{gear.name}</span></h3>
                        </div>
                        <div className="px-[5px] pt-1 text-[15px] [overflow-wrap:anywhere]">
                          <p>{gear.brand}</p>
                          <p>{highlight.reason}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {planGaps.length > 0 && (
                  <>
                    <h2 className="t-h3 px-2 pt-[34px] pb-3.5">Not in your tackle box <span className="t-n">{planGaps.length}</span></h2>
                    <GapList gaps={planGaps} onReAdd={handleReAddGap} reAddingGap={reAddingGap} />
                    {gapsLeftToAdd > 0 && (
                      <button onClick={handleAddGapsToRestock} disabled={isAddingGaps} className="t-btn2 w-full mt-5">
                        {isAddingGaps ? 'Adding…' : `Add ${gapsLeftToAdd === 1 ? 'missing item' : `${gapsLeftToAdd} missing items`} to restock list`}
                      </button>
                    )}
                    <AmazonDisclosure className="mt-3 px-2" />
                  </>
                )}

                <button onClick={() => setIsPackChecklistOpen(true)} className="t-btn w-full mt-4">
                  {packCheckedSet.size > 0
                    ? `Pack checklist (${packCheckedSet.size} of ${packEntries.length} packed)`
                    : 'Generate pack checklist'}
                </button>

                {savedPackId && <div className="mt-3"><SavedNote /></div>}
              </div>
            )}
          </div>
        )}

        {section === 'plan-checklist' && (currentPlan ? (
        <PackChecklist
          tripLabel={[tripLocation, tripSpeciesInput, tripConditions].filter(Boolean).join(', ')}
          tactics={currentPlan.trip_summary}
          entries={packEntries}
          gaps={planGaps}
          checked={packCheckedSet}
          onToggle={togglePacked}
          onReset={() => setPackChecked([])}
          onAddGaps={handleAddGapsToRestock}
          isAddingGaps={isAddingGaps}
          onReAddGap={handleReAddGap}
          reAddingGap={reAddingGap}
          onRemoveEntry={removePackEntry}
          onRestoreEntry={restorePackEntry}
          hiddenCount={countHiddenGear(currentPlan, items, hiddenPackItems)}
          onRestoreHidden={() => setHiddenPackItems([])}
          onAddCustom={addCustomPackItem}
          inventory={inventoryPickerItems(items)}
          onAddFromInventory={addPackItemsFromInventory}
          save={{
            saved: !!savedPackId,
            saving: isSavingPack,
            defaultTitle: defaultPackTitle(splitSpecies(tripSpeciesInput), tripLocation),
            onSave: handleSavePackList,
          }}
          onClose={() => setIsPackChecklistOpen(false)}
        />
        ) : (
          <SectionHeader
            title="Pack checklist"
            subtitle="Plan a trip first, then generate its pack checklist."
            onClose={() => goTo('/plan')}
            closeLabel="Back to the trip planner"
          />
        ))}

        {(section === 'packs' || section === 'pack-checklist') && (
          <PackListsSection
            session={session}
            items={items}
            setItems={setItems}
            openPackId={openPackId}
            onOpenPack={(id) => goTo(`/packs/${encodeURIComponent(id)}`)}
            onClosePack={() => goTo('/packs')}
            onClose={goHome}
            onPlanTrip={() => goTo('/plan')}
          />
        )}

        {section === 'restock' && (
          <div>
            <SectionHeader
              title="Restock list"
              subtitle="Gear to replace or buy, with links to find it."
              onClose={goHome}
            />
            {restockItems.length === 0 ? (
              <div className="t-box t-empty">
                <p>Nothing to replace.</p>
                <p className="mt-1">Tap <b>Replace it</b> in any item&apos;s details to build your shopping list.</p>
              </div>
            ) : (
              <ul className="t-box t-rs">
                {restockItems.map((item) => {
                  const suggested = item.notes?.startsWith(SUGGESTED_NOTE_PREFIX);
                  const photo = item.image_urls?.[0] || item.image_url;
                  return (
                    <li key={item.id} className="min-w-0">
                      <div className={`t-pic ${photo ? '' : 'none'}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <div className="t-ph">{photo ? <img src={photo} alt={item.name} /> : <GearPlaceholder />}</div>
                        <h2 className="t-cut t-h3"><span className="clamp">{item.name}</span></h2>
                      </div>
                      <div className="flex items-start justify-between gap-3 pl-1.5 pt-1.5">
                        <div className="min-w-0 [overflow-wrap:anywhere]">
                          <p>{item.brand || (suggested ? 'From trip plan' : item.type)}</p>
                          <p>{[item.color, item.depth && item.depth !== 'N/A' ? item.depth : '', !item.color && item.type].filter(Boolean).join(', ')}</p>
                        </div>
                        <button onClick={() => toggleGhost(item.id, item.is_ghost, { withUndo: true })} className="t-btn2 shrink-0">
                          {suggested ? 'Bought' : 'Replaced'}
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-x-5 pl-1.5">
                        <AmazonLink brand={item.brand} name={item.name} />
                        <button onClick={() => removeFromRestock(item)} className="t-lnk" aria-label={`Remove ${item.name} from restock list`}>Remove</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="px-2 pt-6">
              <p className="t-h3 flex justify-between gap-4"><span>Items to buy</span><span>{restockItems.length}</span></p>
              {restockItems.length > 0 && firstName && (
                <p className="t-fine mt-2">Shares as &ldquo;{firstName}&rsquo;s restock list&rdquo;</p>
              )}
            </div>
            <button onClick={() => handleShareRestockList()} disabled={restockItems.length === 0 || isSharingList} className="t-btn w-full mt-4">
              {copiedToClipboard ? <><Check /> Link copied</> : isSharingList ? <><Loader2 className="animate-spin" /> Creating link…</> : 'Share list'}
            </button>
            {restockItems.length > 0 && <AmazonDisclosure className="mt-3 px-2" />}
          </div>
        )}
      </main>
      )}

      <div className={`${section === 'gear' ? 't-wrap' : 't-page'} mt-6`}><LegalFooter /></div>

      {namePrompt && (
        <NamePrompt
          reason={namePrompt}
          onDone={(name) => {
            const wasShare = namePrompt === 'share';
            setNamePrompt(null);
            setTypedFirstName(name);
            if (wasShare) handleShareRestockList(name);
          }}
          onSkip={() => {
            if (namePrompt === 'welcome') {
              try { localStorage.setItem(namePromptSkipKey, '1'); } catch { /* ignore */ }
            }
            setNamePrompt(null);
          }}
        />
      )}

      {undoToast && (
        <div className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] sm:bottom-24 inset-x-2.5 z-50 flex justify-center pointer-events-none" role="status" aria-live="polite">
          <div className="t-toast pointer-events-auto">
            <span className="flex-1 min-w-0">
              <span className="block truncate font-bold">{undoToast.name}</span>
              <span className="block">
                {undoToast.nowGhost
                  ? 'Moved to restock list'
                  : (() => { const it = items.find(i => i.id === undoToast.id); return it && isOnTheWay(it) ? 'Added to your gear: on its way. Add photos when it arrives.' : 'Back in your gear'; })()}
              </span>
            </span>
            <button onClick={() => { toggleGhost(undoToast.id, undoToast.nowGhost); setUndoToast(null); }} className="t-btn min-h-[46px] shrink-0">Undo</button>
          </div>
        </div>
      )}

      {detailItem && (
        <GearDetailSheet
          item={detailItem}
          onClose={() => { if (!zoomedImageUrl) setDetailItemId(null); }}
          onEditSpecs={openSpecsEditor}
          onEditNotes={openNotesEditor}
          onEditPhotos={openPhotosEditor}
          onToggleGhost={toggleGhost}
          onDeleteItem={setItemToDelete}
          onShareCard={(it) => setShareCardItemId(it.id)}
          onAddToPack={(it) => setAddToPackItemId(it.id)}
          onGetTips={handleGetTips}
          onDeleteTip={handleDeleteTip}
          tipsLoading={tipsLoadingId === detailItem.id}
          tipsError={tipsError?.id === detailItem.id ? tipsError.message : null}
          onFilterBrand={handleBrandClick}
          onFilterCategory={handleCategoryClick}
          onFilterLocation={(env) => { setActiveEnvFilter(env); scrollToSection('my-gear-section'); }}
          onZoomImage={openZoom}
        />
      )}

      {addToPackItem && (
        <AddToPackSheet
          item={addToPackItem}
          items={items}
          userId={session.user.id}
          onClose={() => setAddToPackItemId(null)}
        />
      )}

      {shareCardItem && (
        <ShareCardSheet
          item={shareCardItem}
          senderName={typedFirstName || firstName}
          onNeedName={() => setNamePrompt('card')}
          onClose={() => setShareCardItemId(null)}
        />
      )}

      {zoomedImageUrl && (
        <ZoomLightbox
          images={zoom!.images}
          startIndex={zoom!.index}
          onClose={() => setZoom(null)}
          onSaveEnhanced={handleSaveEnhanced}
          onRevertEnhanced={handleRevertEnhanced}
        />
      )}

      {itemToEditPhotos && (
        <Popup title="Edit photos" wide onClose={() => setItemToEditPhotos(null)}>
          <p className="px-2.5 pb-3">{[itemToEditPhotos.brand, itemToEditPhotos.name].filter(Boolean).join(' ')}, {modalPhotos.length} of 4 photos</p>
          <PhotoGrid
            photos={modalPhotos}
            onRemove={removeModalPhoto}
            onPin={pinModalHero}
            uploading={isUploading}
            disabled={isUploading}
            onUpload={handleModalPhotoUpload}
            emptyLabel="Add photo"
          />
          <label className="t-switch my-2">
            Auto-enhance new photos
            <input type="checkbox" role="switch" checked={autoEnhance} onChange={(ev) => setAutoEnhance(ev.target.checked)} />
          </label>
          <PopupButtons label="Save photos" busy={isSavingPhotos} disabled={isSavingPhotos || isUploading} onSave={saveUpdatedPhotos} onCancel={() => setItemToEditPhotos(null)} />
        </Popup>
      )}

      {itemToEditSpecs && (
        <Popup title="Edit specs" wide onClose={() => setItemToEditSpecs(null)}>
          <GearFields values={editedSpecs} onChange={(patch) => setEditedSpecs({ ...editedSpecs, ...patch })} />
          <p className="px-2 pt-4 pb-2 text-[15px] font-medium">Tag the places you&apos;ll use it</p>
          <PlaceTags selected={editedSpecs.environment_tags} onToggle={toggleModalEnvTag} />
          <div className="h-4" />
          <PopupButtons label="Save specs" busy={isSavingSpecs} disabled={isSavingSpecs} onSave={saveUpdatedSpecs} onCancel={() => setItemToEditSpecs(null)} />
        </Popup>
      )}

      {itemToEditNotes && (
        <Popup title="Edit notes" onClose={() => setItemToEditNotes(null)}>
          <label className="t-field mb-2">
            <span>{[itemToEditNotes.brand, itemToEditNotes.name].filter(Boolean).join(' ')}</span>
            <textarea
              rows={5}
              value={editedNotes}
              onChange={(e) => setEditedNotes(e.target.value)}
              placeholder="Log hook sizes, leader line recommendations, brackish water action, or field tests…"
              className="t-in"
            />
          </label>
          <PopupButtons label="Save notes" busy={isSavingNotes} disabled={isSavingNotes} onSave={saveUpdatedNotes} onCancel={() => setItemToEditNotes(null)} />
        </Popup>
      )}

      {itemToDelete && (
        <div className="t-scrim z-[70]" role="alertdialog" aria-modal="true" aria-labelledby="delete-item-title">
          <div className="t-mid">
            <div className="t-pop">
              <div className="px-2.5 pt-3 pb-5">
                <h2 id="delete-item-title" className="t-h2">Delete this item?</h2>
                <p className="mt-2.5 [overflow-wrap:anywhere]">
                  <b>{[itemToDelete.brand, itemToDelete.name].filter(Boolean).join(' ')}</b> will be removed from your gear.
                  Once it&apos;s gone, it&apos;s gone: this can&apos;t be undone.
                </p>
              </div>
              <div className="t-two">
                <button onClick={() => setItemToDelete(null)} className="t-btn3 min-h-[54px]">Cancel</button>
                <button onClick={confirmPermanentDelete} disabled={isDeleting} className="t-btn2 min-h-[54px]">
                  {isDeleting ? <Loader2 className="animate-spin" aria-label="Deleting" /> : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Phones only: thumb-reach shortcut back to the top, just above the bottom bar */}
      <button
        onClick={scrollToTop}
        aria-label="Back to top"
        tabIndex={showBackToTop && !sheetOpen ? 0 : -1}
        aria-hidden={!showBackToTop || sheetOpen}
        className={`sm:hidden fixed right-4 bottom-[calc(max(10px,env(safe-area-inset-bottom))+5rem)] z-40 w-14 h-14 rounded-[20px] bg-[#0b0b0b] text-white grid place-items-center transition-opacity duration-200 ${
          showBackToTop && !sheetOpen ? '' : 'opacity-0 pointer-events-none'
        }`}
      >
        <ArrowUp className="w-6 h-6" />
      </button>

      {section === 'gear' && !sheetOpen && (
        <button onClick={openAddGear} className="t-fab hidden sm:flex" aria-label="Add gear"><Plus /> Add gear</button>
      )}

      {/* Phones: thumb-reach bottom bar with search, the three main actions and Add gear */}
      <nav aria-label="Main actions" className="t-bar sm:hidden">
        {mobileSearchOpen ? (
          <div className="flex items-center gap-3 flex-1 min-w-0 pl-4">
            <Search className="w-[22px] h-[22px] shrink-0" />
            <input
              ref={mobileSearchRef}
              type="search"
              enterKeyHint="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              placeholder="Search your gear…"
              aria-label="Search gear by name, brand, species, specs, colour or location"
            />
            {/* One close: clears the search and shows the whole tackle box again. */}
            <CloseButton onClick={() => { setSearchQuery(''); setMobileSearchOpen(false); }} label="Clear and close search" className="!bg-white text-[#0b0b0b] mr-1" />
          </div>
        ) : (
          <>
            {([
              { key: 'search', label: 'Search', icon: <Search />, onClick: () => { closeSheets(); goHome(); setMobileSearchOpen(true); }, active: section === 'gear' && !!searchQuery.trim(), badge: 0, aria: searchQuery ? `Search: ${searchQuery}` : 'Search' },
              { key: 'plan', label: 'Plan', icon: <MapPin />, onClick: togglePlan, active: navKey === 'plan', badge: 0, aria: 'Plan: AI trip planner' },
              { key: 'pack', label: 'Pack', icon: <ListChecks />, onClick: togglePacks, active: navKey === 'packs', badge: 0, aria: 'Pack: my pack lists' },
              { key: 'restock', label: 'Restock', icon: <ShoppingBag />, onClick: toggleRestock, active: navKey === 'restock', badge: allGhostCount, aria: `Restock list (${allGhostCount})` },
            ]).map((b) => (
              <button
                key={b.key}
                onClick={b.onClick}
                className="t-tab"
                data-on={b.active}
                aria-current={b.active && b.key !== 'search' ? 'page' : undefined}
                aria-label={b.aria}
              >
                {b.icon}
                <span>{b.label}</span>
                {b.badge > 0 && <span className="t-badge">{b.badge}</span>}
              </button>
            ))}
            {/* Gear grid: Add gear. Anywhere else: back to the gear grid (thumb-reach version of the X). */}
            {section === 'gear' && !sheetOpen ? (
              <button onClick={openAddGear} className="t-tab add" aria-label="Add gear"><Plus /><span>Add</span></button>
            ) : (
              <button onClick={() => { closeSheets(); goHome(); }} className="t-tab" aria-label="Gear: back to my gear"><LayoutGrid /><span>Gear</span></button>
            )}
          </>
        )}
      </nav>

      {isAddModalOpen && (
        <Cover label="Add new gear" onClose={() => setIsAddModalOpen(false)}>
          <div className="t-page sm:pt-2">
            <SectionHeader title="Add new gear" onClose={() => setIsAddModalOpen(false)} />
            <form onSubmit={handleAddLure}>
              <section className="t-box">
                <div className="px-2.5 pt-3 pb-3.5">
                  <h2 className="t-name text-[18px]">Images <span className="t-n">{formData.image_urls.length}/4</span></h2>
                  <p className="mt-1">AI scans the first image for specs</p>
                </div>
                <PhotoGrid
                  photos={formData.image_urls}
                  onRemove={removeImage}
                  onPin={pinAsHero}
                  uploading={isUploading}
                  disabled={isUploading || isExtracting}
                  onUpload={handleImageUpload}
                  emptyLabel="Snap your gear"
                />
                <label className="t-switch mt-2">
                  <span>
                    Auto-enhance photos
                    {lastUploadEnhanced && autoEnhance && <span className="block t-mute text-sm font-normal">Last photo enhanced</span>}
                  </span>
                  <input type="checkbox" role="switch" checked={autoEnhance} onChange={(ev) => setAutoEnhance(ev.target.checked)} />
                </label>
                {formData.image_urls.length > 0 && (
                  <button
                    type="button"
                    onClick={() => extractMetadataFromImage(formData.image_urls[0])}
                    disabled={isExtracting}
                    className="t-btn2 w-full mt-2 min-h-[54px] rounded-[20px]"
                  >
                    {isExtracting ? <><Loader2 className="animate-spin" /> Gemini is scanning the photo…</> : <><Wand2 /> Rescan photo 1 with AI</>}
                  </button>
                )}
                {extractionError && <div role="alert" className="t-msg mt-2"><AlertTriangle /><span>{extractionError}</span></div>}
              </section>

              <section className="t-box !pt-4">
                <GearFields placeholders values={formData} onChange={(patch) => setFormData({ ...formData, ...patch })} />
              </section>

              <section className="t-box">
                <h2 className="t-name text-[18px] px-2.5 pt-3 pb-3.5">Tag the places you&apos;ll use it</h2>
                <PlaceTags selected={formData.environment_tags} onToggle={toggleAddFormEnvTag} />
              </section>

              <section className="t-box">
                <label className="t-field pt-2">
                  <span>Add notes</span>
                  <textarea
                    rows={3}
                    placeholder="e.g. Recommended hook size #1/0, best in brackish estuaries…"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className="t-in"
                  />
                </label>
              </section>

              <button type="submit" disabled={isSubmitting || isUploading || isExtracting} className="t-btn w-full mt-3">
                {isSubmitting ? <><Loader2 className="animate-spin" /> Saving…</> : 'Save to my gear'}
              </button>
            </form>
          </div>
        </Cover>
      )}

    </div>
  );
}
