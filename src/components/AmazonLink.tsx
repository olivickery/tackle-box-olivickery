'use client';

import { amazonSearchUrl, AMAZON_DISCLOSURE } from '../lib/affiliate';

/** "Find on Amazon" affiliate link (opens amazon.com.au search in a new tab). */
export function AmazonLink({
  brand, name, compact = false, button = false, className = '',
}: {
  brand?: string;
  name: string;
  /** Short "Amazon" label for tight rows. */
  compact?: boolean;
  /** Black button instead of an underlined link. */
  button?: boolean;
  className?: string;
}) {
  return (
    <a
      href={amazonSearchUrl({ brand, name })}
      target="_blank"
      rel="sponsored noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      aria-label={`Find ${[brand, name].filter(Boolean).join(' ')} on Amazon (opens in a new tab)`}
      className={`shrink-0 whitespace-nowrap ${button ? 't-btn2 !px-3.5 text-[15px]' : 't-lnk'} ${className}`}
    >
      {compact ? 'Amazon' : 'Find on Amazon'}
    </a>
  );
}

/** Small-print Amazon Associates disclosure, shown wherever affiliate links appear. */
export function AmazonDisclosure({ className = '' }: { className?: string }) {
  return <p className={`t-fine ${className}`}>{AMAZON_DISCLOSURE}</p>;
}
