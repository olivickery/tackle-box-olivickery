'use client';

import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { cleanName, profileFields } from '../lib/profile';

/**
 * Asks an existing account (created before names were collected) for its name.
 * Saves to the auth user's metadata; the session refreshes automatically.
 */
export default function NamePrompt({
  reason, onDone, onSkip,
}: {
  reason: 'welcome' | 'share' | 'card';
  onDone: (firstName: string) => void;
  onSkip: () => void;
}) {
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [optIn, setOptIn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cleanName(first)) return;
    setSaving(true);
    setError(null);
    const fields = profileFields(first, last, optIn);
    const { error } = await supabase.auth.updateUser({ data: fields });
    setSaving(false);
    if (error) {
      setError("Couldn't save just now. Please try again.");
      return;
    }
    onDone(fields.first_name);
  };

  return (
    <div className="t-scrim z-[80]" role="dialog" aria-modal="true" aria-labelledby="name-prompt-title">
      <div className="t-mid">
        <form onSubmit={save} className="t-pop">
          <div className="px-2.5 pt-3 pb-4">
            <h2 id="name-prompt-title" className="t-h2">
              {reason !== 'welcome' ? 'Add your name to share' : 'What should we call you?'}
            </h2>
            <p className="mt-2.5">
              {reason === 'card'
                ? 'Gift cards show your first name, like “Oli sent you…”, so people know who it’s from.'
                : reason === 'share'
                ? 'Shared lists show your first name, like “Oli’s restock list”, so people know who sent it.'
                : 'Add your name to your account. Your first name appears on lists you share.'}
            </p>
          </div>
          {error && <p role="alert" className="t-msg mb-2">{error}</p>}
          <div className="t-two">
            <input type="text" required autoFocus autoComplete="given-name" placeholder="First name" aria-label="First name"
              maxLength={40} value={first} onChange={(e) => setFirst(e.target.value)} className="t-in" />
            <input type="text" autoComplete="family-name" placeholder="Last name" aria-label="Last name (optional)"
              maxLength={40} value={last} onChange={(e) => setLast(e.target.value)} className="t-in" />
          </div>
          <label className="t-check my-2 select-none">
            <input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} />
            <span>Email me fishing tips and Tacklebox IQ news. Optional, unsubscribe any time.</span>
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={onSkip} className="t-btn3">
              {reason !== 'welcome' ? 'Cancel' : 'Not now'}
            </button>
            <button type="submit" disabled={saving || !cleanName(first)} className="t-btn flex-1">
              {saving && <Loader2 className="animate-spin" />}
              {reason === 'share' ? 'Save and share' : reason === 'card' ? 'Save and continue' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
