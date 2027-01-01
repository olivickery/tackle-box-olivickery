import Link from 'next/link';
import { SUPPORT_EMAIL } from '../lib/site';
import { AMAZON_DISCLOSURE } from '../lib/affiliate';

/** Site footer with legal links. Server-safe; used on the overview, in the app and on legal pages. */
export default function LegalFooter({ className = '' }: { className?: string }) {
  return (
    <footer className={`w-full text-sm t-mute ${className}`}>
      <div className="grid gap-2.5 px-2 pt-5 pb-9">
        <nav aria-label="Legal" className="flex flex-wrap gap-x-[18px] text-[#0b0b0b]">
          <Link href="/privacy" className="t-a py-1.5">Privacy Policy</Link>
          <Link href="/terms" className="t-a py-1.5">Terms of Service</Link>
          <a href={`mailto:${SUPPORT_EMAIL}`} className="t-a py-1.5">Contact</a>
        </nav>
        <p>AI suggestions are a guide only. Always check conditions and local fishing rules.</p>
        <p>{AMAZON_DISCLOSURE}</p>
        <p>© {new Date().getFullYear()} Tacklebox IQ</p>
      </div>
    </footer>
  );
}
