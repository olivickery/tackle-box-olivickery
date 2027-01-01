import type { Metadata } from 'next';
import { cache } from 'react';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import PublicHeader from '../../../components/PublicHeader';
import LegalFooter from '../../../components/LegalFooter';
import { AmazonLink, AmazonDisclosure } from '../../../components/AmazonLink';
import { normalizeSupabaseUrl } from '../../../lib/supabase';


interface SharedItem { brand?: string; name: string; detail?: string }
interface SharedList { title: string; items: SharedItem[]; created_at: string; expires_at: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// cache(): generateMetadata and the page share one lookup per request.
const loadList = cache(async (id: string): Promise<SharedList | null> => {
  if (!UUID.test(id)) return null;
  const supabase = createClient(
    normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await supabase.rpc('get_shared_list', { list_id: id });
  if (error || !Array.isArray(data) || data.length === 0) return null;
  const row = data[0];
  const items = (Array.isArray(row.items) ? row.items : [])
    .filter((i: unknown): i is SharedItem => !!i && typeof (i as SharedItem).name === 'string' && !!(i as SharedItem).name.trim());
  return { title: row.title, items, created_at: row.created_at, expires_at: row.expires_at };
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const list = await loadList(id);
  const title = list ? list.title : 'Shared restock list';
  const description = list
    ? `${list.items.length} ${list.items.length === 1 ? 'item' : 'items'} of fishing gear to restock, shared from Tacklebox IQ.`
    : 'A fishing gear restock list shared from Tacklebox IQ.';
  return {
    title: `${title} | Tacklebox IQ`,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, siteName: 'Tacklebox IQ', type: 'website' },
  };
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default async function SharedListPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const list = await loadList(id);

  return (
    <div className="min-h-screen">
      <PublicHeader action="Get the app" />

      <main className="w-full max-w-[880px] mx-auto px-2.5">
        {!list ? (
          <div className="px-2 pt-7 pb-10 sm:pt-[60px]">
            <h1 className="t-h1">This list isn&apos;t available</h1>
            <p className="mt-2.5">The link may have expired (shared lists last 30 days) or been mistyped.</p>
            <Link href="/" className="t-btn mt-6">About Tacklebox IQ</Link>
          </div>
        ) : (
          <>
            <div className="px-2 pt-[26px] pb-[18px] sm:pt-[60px] sm:pb-6">
              <h1 className="t-h1">{list.title}</h1>
              <p className="mt-2.5">
                {list.items.length} {list.items.length === 1 ? 'item' : 'items'}, shared {formatDate(list.created_at)}. Link expires {formatDate(list.expires_at)}.
              </p>
            </div>

            <ul className="t-box !py-1.5 !pl-4 sm:!pl-5 divide-y-2 divide-white">
              {list.items.map((item, idx) => (
                <li key={idx} className="flex items-center justify-between gap-3 py-[13px]">
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    {item.brand && <span className="block text-[15px] text-[#555]">{item.brand}</span>}
                    <span className="t-name block text-[18px]">{item.name}</span>
                    {item.detail && <span className="block text-[15px] text-[#555]">{item.detail}</span>}
                  </div>
                  <AmazonLink brand={item.brand} name={item.name} button />
                </li>
              ))}
            </ul>

            <AmazonDisclosure className="px-2 pt-2.5 pb-[26px]" />

            <section className="t-box">
              <h2 className="t-h2 px-2.5 pt-3.5 pb-4 leading-[1.05]">Keep your own tackle box sorted</h2>
              <p className="px-2.5 pb-[18px] text-[17px]">Tacklebox IQ tracks your gear, plans trips and builds restock lists. Free to use.</p>
              <Link href="/" className="t-btn w-full sm:w-60 sm:ml-2.5 sm:mb-3">Get started</Link>
            </section>
          </>
        )}
        <LegalFooter className="mt-4" />
      </main>
    </div>
  );
}
