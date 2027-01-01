'use client';

import React, { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Loader2, AlertTriangle, Check } from 'lucide-react';
import { supabase } from '../lib/supabase';
import Wordmark from './Wordmark';
import Landing from './Landing';
import Link from 'next/link';
import { profileFields } from '../lib/profile';

type Mode = 'signin' | 'signup' | 'forgot' | 'recovery';

const SUBTITLES: Record<Mode, string> = {
  signin: 'Sign in for smart gear management',
  signup: 'Create your free account',
  forgot: 'Reset your password',
  recovery: 'Choose a new password',
};

const SUBMIT_LABELS: Record<Mode, string> = {
  signin: 'Sign in',
  signup: 'Create account',
  forgot: 'Send reset link',
  recovery: 'Save new password',
};

export default function AuthGate({
  children,
}: {
  children: (session: Session) => React.ReactNode;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);

  // A reset-email link lands with "type=recovery" in the URL hash.
  // /?auth=signup or /?auth=signin (e.g. from a gift link) opens that form directly.
  const [authParam] = useState(() =>
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('auth') : null
  );
  const [mode, setMode] = useState<Mode>(() =>
    typeof window !== 'undefined' && window.location.hash.includes('type=recovery') ? 'recovery'
      : authParam === 'signup' ? 'signup' : 'signin'
  );
  // Signed-out visitors see the overview page first (not when arriving from a reset or gift link).
  const [showLanding, setShowLanding] = useState(() => mode !== 'recovery' && authParam !== 'signup' && authParam !== 'signin');
  useEffect(() => {
    if (authParam) window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  }, [authParam]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setChecking(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      // Arrived from a reset-password email: hold the vault back until a new password is set.
      if (event === 'PASSWORD_RECOVERY') {
        setMode('recovery');
        setError(null);
        setNotice(null);
        setPassword('');
        setConfirmPassword('');
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setNotice(null);
    setPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
    } else if (mode === 'signup') {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: profileFields(firstName, lastName, marketingOptIn) },
      });
      if (error) {
        setError(error.message);
      } else if (!data.session) {
        switchMode('signin');
        setNotice('Account created. Check your email to confirm, then sign in.');
      }
    } else if (mode === 'forgot') {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      if (error) {
        setError(error.message);
      } else {
        // Same message whether or not the account exists, so emails can't be probed.
        setNotice('If an account exists for that email, a reset link is on its way. Check your inbox.');
      }
    } else if (mode === 'recovery') {
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
      } else {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) {
          setError(error.message);
        } else {
          switchMode('signin');
          // Session is already active, so this drops straight into the vault.
        }
      }
    }
    setSubmitting(false);
  };

  if (checking) {
    return (
      <div className="min-h-screen flex flex-col">
        <div className="t-top"><div className="h-16" /></div>
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin" aria-label="Loading" />
        </div>
      </div>
    );
  }

  if (session && mode !== 'recovery') {
    // Key on user id so switching accounts fully remounts the app state.
    return <React.Fragment key={session.user.id}>{children(session)}</React.Fragment>;
  }

  if (showLanding && mode !== 'recovery') {
    return (
      <Landing
        onGetStarted={() => {
          switchMode('signup');
          setShowLanding(false);
        }}
        onSignIn={() => {
          switchMode('signin');
          setShowLanding(false);
        }}
      />
    );
  }

  const showEmail = mode !== 'recovery';
  const showPassword = mode !== 'forgot';

  return (
    <div className="min-h-screen flex flex-col">
      {/* Solid pinned header, like the rest of the app, so iOS tints the status bar white. */}
      <header className="t-top">
        <div className="t-wrap">
          <div className="t-toprow">
            <button type="button" onClick={() => setShowLanding(true)} className="min-h-11" aria-label="About Tacklebox IQ">
              <Wordmark mark />
            </button>
          </div>
        </div>
      </header>
      <main className="w-full max-w-[480px] mx-auto px-2.5 pt-10 sm:pt-[86px] pb-8">
        <h1 className="t-h1 text-[32px] sm:text-[42px] px-2">Tacklebox IQ</h1>
        <p className="px-2 pt-2 pb-[22px] text-[17px]">{SUBTITLES[mode]}</p>

        <div className="t-box">
          {error && (
            <div role="alert" className="t-msg mb-2"><AlertTriangle /><span>{error}</span></div>
          )}
          {notice && (
            <div role="status" className="t-msg mb-2"><Check /><span>{notice}</span></div>
          )}

          <form onSubmit={handleSubmit} className="grid gap-2">
            {mode === 'signup' && (
              <div className="t-two">
                <input
                  type="text"
                  required
                  autoComplete="given-name"
                  placeholder="First name"
                  aria-label="First name"
                  maxLength={40}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="t-in"
                />
                <input
                  type="text"
                  autoComplete="family-name"
                  placeholder="Last name"
                  aria-label="Last name (optional)"
                  maxLength={40}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="t-in"
                />
              </div>
            )}
            {showEmail && (
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="Email"
                aria-label="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="t-in"
              />
            )}
            {showPassword && (
              <input
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                placeholder={mode === 'recovery' ? 'New password' : 'Password'}
                aria-label={mode === 'recovery' ? 'New password' : 'Password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="t-in"
              />
            )}
            {mode === 'recovery' && (
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                placeholder="Confirm new password"
                aria-label="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="t-in"
              />
            )}

            {mode === 'signup' && (
              <label className="t-check select-none">
                <input type="checkbox" checked={marketingOptIn} onChange={(e) => setMarketingOptIn(e.target.checked)} />
                <span>Email me fishing tips and Tacklebox IQ news. Optional, unsubscribe any time.</span>
              </label>
            )}

            <button type="submit" disabled={submitting} className="t-btn w-full">
              {submitting && <Loader2 className="animate-spin" />}
              {SUBMIT_LABELS[mode]}
            </button>

            {mode === 'signup' && (
              <p className="t-fine px-2 pt-0.5 pb-2">
                By creating an account you agree to the{' '}
                <Link href="/terms" className="t-a text-[#0b0b0b]">Terms</Link> and{' '}
                <Link href="/privacy" className="t-a text-[#0b0b0b]">Privacy Policy</Link>.
              </p>
            )}

            {mode === 'signin' && (
              <button type="button" onClick={() => switchMode('forgot')} className="t-lnk justify-self-center">
                Forgot password?
              </button>
            )}
          </form>
        </div>

        {mode !== 'recovery' && (
          <div className="grid justify-items-center mt-3">
            <button
              type="button"
              onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}
              className="t-lnk text-base font-semibold"
            >
              {mode === 'signin' ? 'New here? Create an account' : mode === 'signup' ? 'Already have an account? Sign in' : 'Back to sign in'}
            </button>
            <button type="button" onClick={() => setShowLanding(true)} className="t-lnk">About Tacklebox IQ</button>
          </div>
        )}
      </main>
    </div>
  );
}
