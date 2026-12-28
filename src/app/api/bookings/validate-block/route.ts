import { NextResponse } from 'next/server';
import { sb } from '@/lib/supabase-db';

async function lookupBlock(block: string, eventId: string) {
  if (eventId) {
    const { data: settingRow } = await sb
      .from('settings')
      .select('data')
      .eq('id', `blockCategories__${eventId}`)
      .maybeSingle();
    const list = (settingRow?.data as { blocks?: any[] } | null)?.blocks;
    if (Array.isArray(list)) {
      const found = list.find((b) => String(b?.id || '').trim().toUpperCase() === block);
      if (found) {
        return {
          data: {
            id: block,
            name: found.name || block,
            online: found.online === true,
            counter: found.counter === true || found.online !== true,
            enabled: found.online === true,
          },
          error: null,
        };
      }
    }
  }
  return sb
    .from('block_categories')
    .select('id, name, online, counter, enabled')
    .eq('id', block)
    .maybeSingle();
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const block = String(searchParams.get('block') || '').trim().toUpperCase();
    const eventId = String(searchParams.get('eventId') || '').trim();

    if (!block) {
      return NextResponse.json({ success: false, error: 'Missing block parameter' }, { status: 400 });
    }

    const { data, error } = await lookupBlock(block, eventId);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ success: false, error: `Block "${block}" not found.` }, { status: 404 });
    }

    if (data.online === false) {
      return NextResponse.json(
        {
          success: false,
          online: false,
          error: 'This block is available for counter booking only. Please select another block.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, online: true, block: data });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const block = String(body.block || '').trim().toUpperCase();
    const eventId = String(body.eventId || '').trim();

    if (!block) {
      return NextResponse.json({ success: false, error: 'Missing block in request body' }, { status: 400 });
    }

    const { data, error } = await lookupBlock(block, eventId);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ success: false, error: `Block "${block}" not found.` }, { status: 404 });
    }

    if (data.online === false) {
      return NextResponse.json(
        {
          success: false,
          online: false,
          error: 'This block is available for counter booking only. Please select another block.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, online: true, block: data });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Server error' }, { status: 500 });
  }
}
