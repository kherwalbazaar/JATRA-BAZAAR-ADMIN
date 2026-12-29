import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase-server';
import { requireSuperAdmin } from '@/lib/admin-auth/authorizer';
import { writeAuditLog } from '@/lib/admin-auth/audit';
import { sanitizeNoticeLink, shapeNoticeBarConfig } from '@/lib/notice-bar';

export const dynamic = 'force-dynamic';

const SETTINGS_ID = 'notice_bar';

function fail(error: string, status = 400) {
  return NextResponse.json({ success: false, error }, { status });
}

export async function GET() {
  const auth = await requireSuperAdmin();
  if (!auth.ok) return fail(auth.error, auth.status);

  let supabase;
  try {
    supabase = createSupabaseAdminClient();
  } catch (err) {
    return fail((err as Error).message, 500);
  }

  const { data, error } = await supabase
    .from('settings')
    .select('data, updated_at')
    .eq('id', SETTINGS_ID)
    .maybeSingle();

  if (error) return fail(error.message, 500);

  const isDefault = !data?.data;
  const config = shapeNoticeBarConfig(data?.data || null, true);

  return NextResponse.json({
    success: true,
    isDefault,
    updatedAt: data?.updated_at || config.updatedAt || null,
    config,
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireSuperAdmin();
  if (!auth.ok) return fail(auth.error, auth.status);

  let supabase;
  try {
    supabase = createSupabaseAdminClient();
  } catch (err) {
    return fail((err as Error).message, 500);
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  // Validate individual link URLs if user passed an invalid scheme
  if (Array.isArray(body.items)) {
    for (const raw of body.items) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const rawLink = String(item.linkUrl ?? '').trim();
      if (rawLink && !sanitizeNoticeLink(rawLink)) {
        return fail('Notice link URL must start with "/", "http://", or "https://".', 422);
      }
    }
  }

  const config = shapeNoticeBarConfig(body, false);
  config.updatedAt = new Date().toISOString();

  const { error } = await supabase.from('settings').upsert(
    {
      id: SETTINGS_ID,
      key: SETTINGS_ID,
      description: 'Homepage Notice Bar Announcements',
      data: config,
      updated_by: auth.session.userId,
    },
    { onConflict: 'id' }
  );

  if (error) return fail(error.message, 500);

  await writeAuditLog({
    action: 'settings.notice_bar_updated',
    performedBy: auth.session.userId,
    targetId: SETTINGS_ID,
    metadata: {
      enabled: config.enabled,
      badgeLabel: config.badgeLabel,
      speedSeconds: config.speedSeconds,
      totalCount: config.items.length,
      activeCount: config.items.filter((i) => i.isActive).length,
    },
  });

  return NextResponse.json({
    success: true,
    isDefault: false,
    updatedAt: config.updatedAt,
    config,
  });
}
