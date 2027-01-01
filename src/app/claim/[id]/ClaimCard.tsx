'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Session } from '@supabase/supabase-js';
import { Loader2, Check, AlertTriangle, Package } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import {
  parseSharedCard, headlineFor, claimErrorMessage, copyPhotosToMyFolder,
  PENDING_CLAIM_KEY, type SharedCard,
} from '../../../lib/sharedCards';

type Status = 'idle' | 'claiming' | 'done';

export default function ClaimCard({ id, initial }: { id: string; initial: SharedCard | null }) {
  const [shared, setShared] = useState<SharedCard | null>(initial);
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState(0);
  const router = useRouter();

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      // Signed in: re-read so "is this mine / already claimed" reflects this user.
      if (data.session && initial) {
        const { data: rows } = await supabase.rpc('get_shared_card', { card_id: id });
        if (Array.isArray(rows) && rows[0]) setShared(parseSharedCard(rows[0]));
      }
      setChecking(false);
    });
  }, [id, initial]);

  if (!shared) {
    return (
      <div className="px-2 pt-6 pb-10">
        <h1 className="t-h1">This link isn&apos;t available</h1>
        <p className="mt-2.5">It may have been mistyped, or the sender cancelled it.</p>
        <Link href="/" className="t-btn mt-6">About Tacklebox IQ</Link>
      </div>
    );
  }

  const { card } = shared;
  const spec = card.depth && card.depth !== 'N/A' ? card.depth : '';
  const unavailable = status !== 'done' && (shared.is_claimed || shared.is_expired || shared.is_mine);

  const claim = async () => {
    if (!session) return;
    setStatus('claiming');
    setError(null);
    const { data: newId, error: rpcError } = await supabase.rpc('claim_shared_card', { card_id: id });
    if (rpcError || !newId) {
      setError(claimErrorMessage(rpcError));
      setStatus('idle');
      return;
    }
    // Keep the card's photos working even if the sender later deletes theirs.
    await copyPhotosToMyFolder(String(newId), session.user.id, card.image_urls);
    setStatus('done');
  };

  const signUpFirst = (mode: 'signup' | 'signin') => {
    try { localStorage.setItem(PENDING_CLAIM_KEY, id); } catch { /* ignore */ }
    router.push(`/?auth=${mode}`);
  };

  return (
    <article className="t-box sm:grid sm:grid-cols-[1.15fr_1fr] sm:gap-[26px]">
      <div>
        <div className="t-pic t-giftpic">
          <div className="t-ph">
            {card.image_urls.length > 0
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={card.image_urls[photo]} alt={card.name} />
              : <span className="t-blank"><Package /></span>}
          </div>
          <div className="t-cut">
            <p className="text-[17px] font-semibold pb-1">{headlineFor(shared)}</p>
            <h1 className="t-h1">{card.name}</h1>
          </div>
        </div>
        {card.image_urls.length > 1 && (
          <div className={`t-thumbs ${card.image_urls.length < 4 ? 'few' : ''}`}>
            {card.image_urls.map((src, i) => (
              <button key={src} onClick={() => setPhoto(i)} aria-label={`Photo ${i + 1}`} aria-pressed={i === photo}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="min-w-0 sm:self-center sm:py-3.5 sm:pr-2.5">
        <dl className="t-dl px-2 pt-3.5 pb-1">
          {[
            ['Brand', card.brand],
            ['Type', card.type],
            ['Colour', card.color],
            ['Specs', spec],
            ['Species', card.species.join(', ')],
            ['Where', card.environment_tags.join(', ')],
          ].filter(([, v]) => v).map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
        {card.notes && (
          <div className="t-row px-4 py-3.5 mt-2 mb-2">
            <h2 className="font-[650] mb-1">Notes</h2>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{card.notes}</p>
          </div>
        )}

        {error && <div role="alert" className="t-msg mb-2"><AlertTriangle /><span>{error}</span></div>}

        {status === 'done' ? (
          <>
            <p role="status" className="t-msg mb-2"><Check /> Added to your tackle box</p>
            <Link href="/" className="t-btn w-full">Open my tackle box</Link>
          </>
        ) : unavailable ? (
          <>
            <p className="t-msg mb-2">
              {shared.is_mine ? "This is your own card, so it's already in your tackle box."
                : shared.is_claimed ? 'This card has already been added to someone’s tackle box.'
                : 'This link has expired. Ask for a new one.'}
            </p>
            <Link href="/" className="t-btn w-full">Open Tacklebox IQ</Link>
          </>
        ) : checking ? (
          <div className="flex justify-center py-4"><Loader2 className="w-7 h-7 animate-spin" aria-label="Loading" /></div>
        ) : session ? (
          <button onClick={claim} disabled={status === 'claiming'} className="t-btn w-full">
            {status === 'claiming' && <Loader2 className="animate-spin" />}
            Add to my tackle box
          </button>
        ) : (
          <div className="grid gap-2">
            <button onClick={() => signUpFirst('signup')} className="t-btn w-full">Create a free account to add it</button>
            <button onClick={() => signUpFirst('signin')} className="t-btn3 w-full min-h-[54px] rounded-[20px]">Already have an account? Sign in</button>
            <p className="t-fine px-2 pt-1 pb-1.5">
              Tacklebox IQ keeps track of your fishing gear, plans trips and builds restock lists.
            </p>
          </div>
        )}
      </div>
    </article>
  );
}
