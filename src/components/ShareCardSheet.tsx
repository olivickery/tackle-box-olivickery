'use client';

import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Gift, Handshake, Loader2, Copy, Check, Share2, AlertTriangle } from 'lucide-react';
import type { GearItem } from '../lib/gear';
import { createCardLink } from '../lib/sharedCards';
import CloseButton from './CloseButton';

type Kind = 'copy' | 'transfer';

/**
 * "Share or hand over": makes a one-claim link (and QR code) for a single
 * gear card. A copy leaves the sender's card alone; a hand-over moves the
 * sender's card to their restock list once the link is claimed.
 */
export default function ShareCardSheet({
  item,
  senderName,
  onNeedName,
  onClose,
}: {
  item: GearItem;
  senderName: string;
  onNeedName: () => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<Kind>('copy');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<{ url: string; kind: Kind } | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    if (!link) return;
    QRCode.toDataURL(link.url, { margin: 1, width: 480, color: { dark: '#0b0b0b', light: '#ffffff' } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [link]);

  const label = `${item.brand ? `${item.brand} ` : ''}${item.name}`;

  const create = async () => {
    if (!senderName) { onNeedName(); return; }
    setCreating(true);
    setError(null);
    try {
      const url = await createCardLink(item, senderName, kind === 'transfer');
      setLink({ url, kind });
    } catch (err) {
      console.error('Failed to create card link:', err);
      setError("Couldn't create a link just now. Please try again.");
    }
    setCreating(false);
  };

  const message = link
    ? `${senderName} ${link.kind === 'transfer' ? 'handed you' : 'sent you'} ${label} on Tacklebox IQ`
    : '';

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(`${message}: ${link.url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Could not copy. Press and hold the link to copy it.');
    }
  };

  const shareLink = async () => {
    if (!link) return;
    try {
      await navigator.share({ title: message, text: message, url: link.url });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) copyLink();
    }
  };

  const option = (k: Kind, icon: React.ReactNode, title: string, body: string) => (
    <button
      type="button"
      onClick={() => setKind(k)}
      aria-pressed={kind === k}
      className={`w-full text-left flex gap-3 p-4 rounded-[20px] [&_svg]:w-[22px] [&_svg]:h-[22px] ${kind === k ? 'bg-[#3dff50]' : 'bg-white'}`}
    >
      <span className="shrink-0">{icon}</span>
      <span>
        <span className="block t-name">{title}</span>
        <span className="block mt-1 text-[15px]">{body}</span>
      </span>
    </button>
  );

  return (
    <div className="t-scrim z-[60]" onClick={onClose}>
      <div className="t-mid max-sm:items-end">
        <div role="dialog" aria-modal="true" aria-labelledby="share-card-title" onClick={(e) => e.stopPropagation()} className="t-pop">
          <div className="t-pophead">
            <div>
              <p>Share or hand over</p>
              <h2 id="share-card-title" className="t-h2 mt-1">{label}</h2>
            </div>
            <CloseButton onClick={onClose} />
          </div>

          {!link ? (
            <div className="grid gap-2">
              {option('copy', <Gift />, 'Share a copy',
                'They get their own copy of this card, photos and notes included. Yours stays as it is.')}
              {option('transfer', <Handshake />, 'Hand it over',
                "For gear you're physically giving away. When they add it, your card moves to your restock list with a note saying who has it.")}

              <p className="t-fine px-2.5 py-1.5">
                The link works once and expires after 30 days. Anyone you send it to will see the photos, specs and notes.
              </p>

              {error && <div role="alert" className="t-msg"><AlertTriangle /><span>{error}</span></div>}

              <button onClick={create} disabled={creating} className="t-btn w-full">
                {creating && <Loader2 className="animate-spin" />}
                {kind === 'transfer' ? 'Create hand-over link' : 'Create gift link'}
              </button>
            </div>
          ) : (
            <div className="grid gap-2">
              <p className="px-2.5 pb-1.5">
                {link.kind === 'transfer'
                  ? 'Ask them to scan this, or send them the link. Your card moves to your restock list once they add it.'
                  : 'Ask them to scan this, or send them the link.'}
              </p>
              <div className="t-row p-4">
                <div className="mx-auto w-full max-w-[240px] aspect-square flex items-center justify-center">
                  {qr
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={qr} alt={`QR code for ${link.url}`} className="w-full h-full" />
                    : <Loader2 className="w-7 h-7 animate-spin" />}
                </div>
                <p className="mt-2 text-sm break-all text-center select-all">{link.url}</p>
              </div>

              {error && <p role="alert" className="t-msg">{error}</p>}

              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                <div className="t-two">
                  <button onClick={copyLink} className="t-btn3 min-h-[54px]">
                    {copied ? <Check /> : <Copy />}
                    {copied ? 'Copied' : 'Copy link'}
                  </button>
                  <button onClick={shareLink} className="t-btn"><Share2 /> Send…</button>
                </div>
              ) : (
                <button onClick={copyLink} className="t-btn w-full">
                  {copied ? <Check /> : <Copy />}
                  {copied ? 'Copied' : 'Copy link'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
