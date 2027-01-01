'use client';

import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Wordmark from './Wordmark';
import LegalFooter from './LegalFooter';

/**
 * Screens of the real app, captured with made-up gear (no member's data).
 * Retake them if the app's look changes: 390 x 780, saved at double size in public/front.
 */
const PREVIEWS = [
  { caption: 'Your whole tackle box, in your pocket', src: '/front/screen-gear.jpg', alt: 'The gear screen, with favourite lures at the top' },
  { caption: 'Snap the packet. AI fills in the rest', src: '/front/screen-add.jpg', alt: 'Adding new gear from photos' },
  { caption: 'Plan the trip, get the tactics', src: '/front/screen-plan.jpg', alt: 'The AI trip planner' },
  { caption: 'Tick it off, save it for next time', src: '/front/screen-check.jpg', alt: 'A pack checklist with items ticked off' },
  { caption: 'Never forget what to restock', src: '/front/screen-restock.jpg', alt: 'The restock list' },
];

const FEATURES = [
  { title: 'Photo inventory', body: 'Up to four photos per item, swipe through them instantly and pinch to zoom in on the fine print.' },
  { title: 'Packet scanning', body: 'Photograph the packaging and brand, model, colour, specs and target species are filled in for you.' },
  { title: 'AI trip planner', body: 'Tell it where you are fishing, what you are targeting and the conditions. You get tactics, a loadout from your own gear and the gaps worth filling.' },
  { title: 'Pack lists', body: 'Turn a plan into a checklist and tick gear off as you pack. Add anything from your tackle box, swipe away what you don’t need, and save lists by trip, species or date.' },
  { title: 'Restock list', body: 'Lost a lure? One tap adds it. Trip-plan gaps go on too, and you can copy the whole list for your next tackle shop run.' },
  { title: 'Favourites at a glance', body: 'Star your go-to gear and filter to favourites or items to replace in one tap.' },
  { title: 'Find anything fast', body: 'Live search across brand, colour, specs, species and location, with filters you can stack.' },
  { title: 'Built for your phone', body: 'Designed mobile-first for the boat, the bank and the car park. Your gear and pack lists sync to desktop too.' },
];

const FACTS: [string, string][] = [
  ['Price', 'Free'],
  ['Built for', 'Anglers'],
  ['Works on', 'Phone and desktop'],
  ['Powered by', 'AI trip planner'],
];

export default function Landing({ onGetStarted, onSignIn }: { onGetStarted: () => void; onSignIn: () => void }) {
  const carouselRef = useRef<HTMLDivElement>(null);
  const scrollCarousel = (dir: 1 | -1) =>
    carouselRef.current?.scrollBy({
      left: dir * 270,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });

  return (
    <div className="min-h-screen">
      <header className="t-top">
        <div className="t-wrap">
          <div className="t-toprow !pr-1 sm:!pr-0">
            <Wordmark mark />
            <button onClick={onSignIn} className="t-btn2">Sign in</button>
          </div>
        </div>
      </header>

      <main className="t-wrap pt-1.5">
        {/* Hero */}
        <section className="t-box">
          <div className="t-hero">
            <div className="t-ph">
              <picture>
                <source media="(min-width: 640px)" srcSet="/front/hero.jpg" />
                <img src="/front/popper.jpg" alt="A red and white popper lure on timber" fetchPriority="high" />
              </picture>
            </div>
            <h1 className="t-cut t-h1 text-[32px] sm:text-[clamp(42px,6vw,68px)]">Tacklebox IQ</h1>
          </div>
          <div className="grid gap-[18px] px-2 pt-2 sm:grid-cols-[1fr_auto] sm:items-center sm:px-4 sm:pt-4">
            <div>
              <p className="text-[18px] sm:text-[22px] font-semibold tracking-[-.02em]">Smart gear management</p>
              <p className="t-mute text-[15px]">Fishing, gear inventory</p>
            </div>
            <div className="grid gap-2 -mx-2 sm:mx-0 sm:grid-cols-[190px_130px]">
              <button onClick={onGetStarted} className="t-btn min-h-14 rounded-[20px]">Get started</button>
              <button onClick={onSignIn} className="t-btn3 min-h-14 rounded-[20px]">Sign in</button>
            </div>
          </div>
          <dl className="t-facts px-2 py-2.5 sm:px-4 sm:pt-5">
            {FACTS.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        </section>

        {/* Preview carousel */}
        <section className="pt-7 pb-8 sm:pt-12 sm:pb-14" aria-labelledby="preview-title">
          <div className="flex items-center justify-between pl-2 pb-3 sm:pb-[18px]">
            <h2 id="preview-title" className="t-h2">Preview</h2>
            <div className="flex gap-1.5">
              {([-1, 1] as const).map((dir) => (
                <button
                  key={dir}
                  onClick={() => scrollCarousel(dir)}
                  aria-label={dir < 0 ? 'Previous screen' : 'Next screen'}
                  className="t-iconbtn bg-[#eff0ef]"
                >
                  {dir < 0 ? <ChevronLeft /> : <ChevronRight />}
                </button>
              ))}
            </div>
          </div>
          <div ref={carouselRef} tabIndex={0} role="group" aria-label="Preview screens" className="t-car -mx-2.5 px-2.5 scroll-px-2.5 pb-1.5 sm:mx-0 sm:px-0 sm:scroll-px-0">
            {PREVIEWS.map(({ caption, src, alt }) => (
              <figure key={src}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <div className="screen"><img src={src} alt={alt} width={242} height={484} loading="lazy" /></div>
                <figcaption className="t-name text-[18px] px-2 pt-3">{caption}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* Description */}
        <p className="px-2 pt-1 pb-9 sm:pb-[60px] max-w-[900px] text-[18px] sm:text-[23px] leading-[1.42] tracking-[-.01em] text-pretty">
          Tacklebox IQ keeps every lure, rod, reel and bit of terminal tackle you own in one place, with photos, specs and
          notes. Plan a trip, pack from a checklist, and keep a running restock list. No feeds, no catch maps, no clutter:
          just your gear, what it&apos;s good for, and what to bring next time.
        </p>

        {/* Features */}
        <section className="t-box">
          <h2 className="t-h2 px-2.5 pt-3.5 pb-4 sm:px-3.5 sm:pt-[22px] sm:pb-6">What it does</h2>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ title, body }) => (
              <li key={title} className="px-2 pb-4 sm:px-3.5 sm:pb-6">
                <h3 className="t-name text-[18px] mb-1.5">{title}</h3>
                <p className="text-[#454545]">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* Privacy */}
        <section className="t-box sm:grid sm:grid-cols-[1fr_1.6fr] sm:items-center">
          <h2 className="t-h2 px-2.5 pt-3.5 pb-3 sm:px-3.5">Your gear stays yours</h2>
          <p className="px-2.5 pb-3.5 sm:px-3.5 sm:py-5">
            Every account is private: your gear, notes and pack lists are only visible to you when you&apos;re signed in. There&apos;s
            no feed and nothing is posted publicly. When you use the AI features, only the details needed for that request
            are sent to the AI service.
          </p>
        </section>

        {/* Closing CTA */}
        <section className="px-2 pt-11 pb-10 sm:px-3.5 sm:pt-20 sm:pb-16 max-w-[760px]">
          <h2 className="t-h1 sm:text-[46px]">Ready to sort your tackle box?</h2>
          <p className="my-2.5">Free to use. Set up in a minute.</p>
          <button onClick={onGetStarted} className="t-btn w-full sm:w-60 mt-2.5 mb-1">Get started</button>
          <p className="mt-2">
            Already have an account?{' '}
            <button onClick={onSignIn} className="t-lnk text-base">Sign in</button>
          </p>
        </section>

        <LegalFooter />
      </main>
    </div>
  );
}
