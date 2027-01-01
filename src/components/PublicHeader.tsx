import Link from 'next/link';
import Wordmark from './Wordmark';

/** Solid pinned header for the pages people reach by link (shared lists, gift links, legal). */
export default function PublicHeader({ action }: { action: string }) {
  return (
    <header className="t-top">
      <div className="t-wrap">
        <div className="t-toprow pr-1 sm:pr-0">
          <Link href="/" aria-label="Tacklebox IQ home" className="inline-flex items-center min-h-11"><Wordmark mark /></Link>
          <Link href="/" className="t-btn2 shrink-0 max-[374px]:px-3.5">{action}</Link>
        </div>
      </div>
    </header>
  );
}
