import { supabase } from '../../../lib/supabase';

// Must hit the database on every call, never a cached response.
export const dynamic = 'force-dynamic';

/**
 * Called daily by Vercel Cron (see vercel.json). Supabase pauses free projects
 * after a week without database activity, which takes sign-in down with it.
 * Runs as anon, so row-level security means it can't see any gear, and it
 * returns only ok/failed. That makes it safe to leave open.
 */
export async function GET() {
  const { error } = await supabase.from('gear_items').select('id').limit(1);
  if (error) {
    console.error('keep-alive: Supabase query failed', error);
    return Response.json({ ok: false }, { status: 503 });
  }
  return Response.json({ ok: true });
}
