import React from 'react';

/** Brand wordmark, set wide and heavy. `mark` adds the black "IQ" tile used on the public pages. */
export default function Wordmark({ className = '', mark = false }: { className?: string; mark?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      {mark && <span className="t-mark" aria-hidden="true">IQ</span>}
      <span className="t-wm">Tacklebox IQ</span>
    </span>
  );
}
