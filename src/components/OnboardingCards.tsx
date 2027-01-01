'use client';

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export type OnboardingStepId = 'add' | 'swipe' | 'star' | 'plan' | 'restock';

interface Step {
  id: OnboardingStepId;
  title: string;
  blurb: string;
  how: string[];
  action?: string;
  photo: string;
}

const STEPS: Step[] = [
  {
    id: 'add', title: 'Add your first gear', blurb: 'Take a pic of your item and AI will complete the specs.', action: 'Add gear', photo: '/front/crank2.jpg',
    how: ['Tap the green + button.', 'Take a photo of the packet (or the lure).', 'Brand, model, colour and specs fill in. Check them and save.'],
  },
  {
    id: 'swipe', title: 'Swipe your cards', blurb: 'Every item is a card. Swipe for more.', action: 'Try it', photo: '/front/vibe.jpg',
    how: ['Swipe left on a card to move through photos.', 'Keep going for Specs, Notes and Manage.', 'Tap the magnifier on a photo to zoom right in.'],
  },
  {
    id: 'star', title: 'Star favourites, flag losses', blurb: 'Star your go-to lures. Flag one when it’s lost.', photo: '/front/popper.jpg',
    how: ['Tap the star on a card to make it a favourite.', 'Lost one to a snag? Tap Replace it to add it to your restock list.', 'Filter to favourites or items to replace in list view.'],
  },
  {
    id: 'plan', title: 'Plan a trip', blurb: 'Tactics, a loadout and a pack list.', action: 'Plan a trip', photo: '/front/shad.jpg',
    how: ['Tap Plan and say where, what and the conditions.', 'Get tactics and picks from your own gear.', 'Open the pack checklist, tick things off and save it.'],
  },
  {
    id: 'restock', title: 'Restock and share', blurb: 'Buy what’s missing, or send the list.', action: 'Open restock', photo: '/front/stick.jpg',
    how: ['Tap Restock to see everything you need.', 'Find each item on Amazon in one tap.', 'Share list sends a link to whoever’s buying.'],
  },
];

/* ------------------------------------------------------------------ */
/* Card                                                                */
/* ------------------------------------------------------------------ */

function TipCard({
  step, done, onAction, onDismiss, onSwiped,
}: {
  step: Step; done: boolean;
  onAction: () => void; onDismiss: () => void; onSwiped: () => void;
}) {
  const [side, setSide] = useState<0 | 1>(0);
  const [touchX, setTouchX] = useState<number | null>(null);
  const flip = (to: 0 | 1) => {
    setSide(to);
    if (to === 1) onSwiped();
  };

  return (
    <article className="t-tip min-w-0">
      <div
        className="t-pic select-none"
        onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX === null) return;
          const dx = e.changedTouches[0].clientX - touchX;
          if (dx < -40) flip(1);
          if (dx > 40) flip(0);
          setTouchX(null);
        }}
      >
        {side === 0 ? (
          // eslint-disable-next-line @next/next/no-img-element
          <div className="t-ph"><img src={step.photo} alt="" draggable={false} loading="lazy" /></div>
        ) : (
          <div className="t-ph how">
            <ol>
              {step.how.map((line) => <li key={line}>{line}</li>)}
            </ol>
          </div>
        )}

        <button onClick={onDismiss} className="t-nick" aria-label={`Dismiss tip: ${step.title}`}>
          <X />
        </button>

        {/* Desktop arrow, like gear cards */}
        <button onClick={() => flip(side === 0 ? 1 : 0)} className="t-float t-hover hidden sm:grid right-2 top-1/2 -translate-y-1/2" aria-label={side === 0 ? 'How to' : 'Back to picture'}>
          {side === 0 ? <ChevronRight /> : <ChevronLeft />}
        </button>

        <h3 className="t-cut t-name text-[18px]">{step.title}</h3>
      </div>

      <p className="px-1.5 pt-1.5 pb-2.5">{step.blurb}{done && <> <span className="t-tag">Done</span></>}</p>

      <div className="t-two">
        <button onClick={() => flip(side === 0 ? 1 : 0)} className="t-btn3 min-h-12 px-2.5 text-[15px]">
          {side === 0 ? 'How to' : 'Picture'}
        </button>
        {step.action ? (
          <button onClick={step.id === 'swipe' ? () => flip(1) : onAction} className="t-btn min-h-12 px-2.5 text-[15px]">
            {step.action}
          </button>
        ) : (
          <button onClick={onDismiss} className="t-btn min-h-12 px-2.5 text-[15px]">Got it</button>
        )}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Section                                                             */
/* ------------------------------------------------------------------ */

export default function OnboardingCards({
  visibleIds, doneIds, onAction, onDismiss, onHideAll, onSwiped,
}: {
  visibleIds: OnboardingStepId[];
  doneIds: Set<OnboardingStepId>;
  onAction: (id: OnboardingStepId) => void;
  onDismiss: (id: OnboardingStepId) => void;
  onHideAll: () => void;
  onSwiped: () => void;
}) {
  const steps = STEPS.filter(s => visibleIds.includes(s.id));
  if (steps.length === 0) return null;
  return (
    <section className="t-box pb-3.5" aria-label="Getting started tips">
      <div className="flex items-center justify-between gap-3 pt-1.5 px-2 pl-2.5 sm:px-3.5">
        <h2 className="t-h2">Getting started</h2>
        <button onClick={onHideAll} className="t-lnk shrink-0">Hide all tips</button>
      </div>
      <p className="px-2.5 pb-3.5 sm:px-3.5">
        Explore the five tips below to get a feel for the features.
      </p>
      <div className="t-tips">
        {steps.map(step => (
          <TipCard
            key={step.id}
            step={step}
            done={doneIds.has(step.id)}
            onAction={() => onAction(step.id)}
            onDismiss={() => onDismiss(step.id)}
            onSwiped={onSwiped}
          />
        ))}
      </div>
    </section>
  );
}

export const ONBOARDING_STEP_IDS: OnboardingStepId[] = STEPS.map(s => s.id);
