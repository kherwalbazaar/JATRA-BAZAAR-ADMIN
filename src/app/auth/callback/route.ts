import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { getAdminSession } from '@/lib/admin-auth/session';

export const dynamic = 'force-dynamic';

function safeNext(raw: string | null): string {
  const next = String(raw || '').trim();
  return next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

/**
 * Handles Google/Gmail OAuth callback for Admin Panel sign-in.
 * Exchanges the auth code for a Supabase session cookie, then checks whether
 * the signed-in Gmail belongs to a registered Super Admin or Committee.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = safeNext(searchParams.get('next'));

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=oauth_missing_code`);
  }

  const supabase = await createClient();
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) {
    return NextResponse.redirect(`${origin}/login?error=oauth_failed`);
  }

  const session = await getAdminSession();
  if (!session) {
    await supabase.auth.signOut().catch(() => undefined);
    return NextResponse.redirect(`${origin}/login?error=unregistered_gmail`);
  }

  if (session.isSuperAdmin) {
    return NextResponse.redirect(`${origin}${next}`);
  }

  if (!session.committee) {
    await supabase.auth.signOut().catch(() => undefined);
    return NextResponse.redirect(`${origin}/login?error=unregistered_gmail`);
  }

  if (session.committee.status !== 'APPROVED') {
    return NextResponse.redirect(`${origin}/committee-status`);
  }

  return NextResponse.redirect(`${origin}${next}`);
}
