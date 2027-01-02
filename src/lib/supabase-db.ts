import { createClient } from '@supabase/supabase-js';
import { resolveCanonicalPaymentMethod } from './paymentMethods';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  '';

// The mirror never needs an auth session, and letting this client touch the
// GoTrue storage key makes it a second GoTrueClient alongside
// utils/supabase/client.ts (browser console: "Multiple GoTrueClient
// instances detected").
const sb = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

// ─── Fire-and-forget helpers ─────────────────────────────────────
// These NEVER throw and NEVER block the Firebase write.
// They run AFTER the Firebase write succeeds (via .then()).
//
// Every helper resolves to { ok, error } instead of rejecting, so a
// failed mirror can be detected by the caller. A silent mirror failure
// leaves the admin panel and the customer app out of sync with no
// visible sign, which is exactly what must never happen again.

function logFail(table: string, op: string, err: unknown) {
  console.error(`[supabase-mirror ERROR] ${op} on ${table} failed:`, err);
}

// Postgres rejects INSERT/UPDATE/DELETE on a view, so a mirror aimed at one of
// these fails on every call. `public.shows` is a view over `events`; the
// `events` mirror is what actually persists.
const READ_ONLY_RELATIONS = new Set([
  'shows',
  'block_categories_view',
  'ticket_types_view',
  'banners_view',
]);

export type MirrorResult = { ok: boolean; error?: string };

/** Upsert a row (insert or update by id). */
export function sbUpsert(
  table: string,
  data: Record<string, unknown>,
  options?: { onConflict?: string }
): Promise<MirrorResult> {
  if (!data || Object.keys(data).length === 0) return Promise.resolve({ ok: true });
  if (READ_ONLY_RELATIONS.has(table)) return Promise.resolve({ ok: true });
  const opts = options || (table === 'seats' ? { onConflict: 'event_id,block_id,row_id,seat_number' } : undefined);
  return Promise.resolve(sb.from(table).upsert(data, opts))
    .then(({ error }) => {
      if (error) {
        logFail(table, 'upsert', error.message);
        return { ok: false, error: error.message };
      }
      return { ok: true };
    })
    .catch((err: any) => {
      const message = err?.message || String(err);
      logFail(table, 'upsert', message);
      return { ok: false, error: message };
    });
}

/** Upsert many rows at once. */
export function sbUpsertMany(
  table: string,
  rows: Record<string, unknown>[],
  options?: { onConflict?: string }
): Promise<MirrorResult> {
  if (!rows.length) return Promise.resolve({ ok: true });
  if (READ_ONLY_RELATIONS.has(table)) return Promise.resolve({ ok: true });
  const opts = options || (table === 'seats' ? { onConflict: 'event_id,block_id,row_id,seat_number' } : undefined);
  return Promise.resolve(sb.from(table).upsert(rows, opts))
    .then(({ error }) => {
      if (error) {
        logFail(table, 'upsertMany', error.message);
        return { ok: false, error: error.message };
      }
      return { ok: true };
    })
    .catch((err: any) => {
      const message = err?.message || String(err);
      logFail(table, 'upsertMany', message);
      return { ok: false, error: message };
    });
}

/** Update a row by id. Falls back to insert if row was missing in Supabase. */
export function sbUpdate(table: string, id: string, data: Record<string, unknown>): void {
  if (!id || Object.keys(data).length === 0) return;
  if (READ_ONLY_RELATIONS.has(table)) return;
  Promise.resolve(
    sb.from(table)
      .update(data)
      .eq('id', id)
      .select('id')
  )
    .then(({ data: rows, error }) => {
      if (error) {
        logFail(table, 'update', error.message);
      } else if (!rows || rows.length === 0) {
        // Row did not exist in Supabase yet — insert with id if title or required fields exist
        if (data.title || table !== 'events') {
          Promise.resolve(sb.from(table).upsert({ ...data, id }))
            .then(({ error: upsertErr }) => {
              if (upsertErr) logFail(table, 'fallback-insert', upsertErr.message);
            })
            .catch((err: any) => logFail(table, 'fallback-insert', err?.message || String(err)));
        }
      }
    })
    .catch((err: any) => logFail(table, 'update', err?.message || String(err)));
}

/** Delete a row by id. */
export function sbDelete(table: string, id: string): void {
  if (READ_ONLY_RELATIONS.has(table)) return;
  Promise.resolve(sb.from(table).delete().eq('id', id))
    .then(({ error }) => {
      if (error) logFail(table, 'delete', error.message);
    })
    .catch((err: any) => logFail(table, 'delete', err?.message || String(err)));
}

/** Delete rows matching a filter. */
export function sbDeleteWhere(table: string, column: string, value: unknown): void {
  if (READ_ONLY_RELATIONS.has(table)) return;
  Promise.resolve(sb.from(table).delete().eq(column, value))
    .then(({ error }) => {
      if (error) logFail(table, 'deleteWhere', error.message);
    })
    .catch((err: any) => logFail(table, 'deleteWhere', err?.message || String(err)));
}

/**
 * Convert a Firestore payload to a Supabase-safe row.
 * - Strips undefined values (Supabase rejects them)
 * - Converts nested objects/arrays to JSONB-compatible values
 * - Converts Firestore Timestamp objects to ISO strings
 * - Converts null → null (kept as-is)
 */
export function sbCleanRow(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(data)) {
    if (val === undefined) continue;
    if (val === null) { out[key] = null; continue; }
    // Firestore Timestamp → ISO string
    if (typeof val === 'object' && val !== null && 'toDate' in (val as any) && typeof (val as any).toDate === 'function') {
      out[key] = (val as any).toDate().toISOString();
      continue;
    }
    // Firestore Timestamp with seconds/nanoseconds
    if (typeof val === 'object' && val !== null && 'seconds' in (val as any) && 'nanoseconds' in (val as any)) {
      const ts = val as { seconds: number; nanoseconds: number };
      out[key] = new Date(ts.seconds * 1000).toISOString();
      continue;
    }
    // Arrays and plain objects pass through (Supabase maps to jsonb)
    out[key] = val;
  }
  return out;
}

/**
 * Map a Firestore booking/ticket/seat payload to snake_case Supabase columns.
 * Only maps known fields — unknown fields are dropped silently.
 */
const BOOKING_FIELD_MAP: Record<string, string> = {
  showId: 'show_id',
  eventId: 'event_id',
  eventName: 'event_name',
  committeeId: 'committee_id',
  committeeName: 'committee_name',
  ticketNumber: 'ticket_number',
  ticketTypeId: 'ticket_type_id',
  ticketTypeName: 'ticket_type_name',
  customerName: 'customer_name',
  customerPhone: 'customer_phone',
  customerEmail: 'customer_email',
  unitPrice: 'unit_price',
  ticketAmount: 'ticket_amount',
  baseAmount: 'base_amount',
  convenienceFee: 'convenience_fee',
  gstOnConvenienceFee: 'gst_on_convenience_fee',
  platformCharge: 'platform_charge',
  totalFees: 'total_fees',
  finalCustomerAmount: 'final_customer_amount',
  paymentMethod: 'payment_method',
  transactionId: 'transaction_id',
  bookingDate: 'booking_date',
  bookingTime: 'booking_time',
  bookingStatus: 'booking_status',
  enteredCount: 'entered_count',
  remainingCount: 'remaining_count',
  assignedGate: 'assigned_gate',
  seatCount: 'seat_count',
  seatNumber: 'seat_number',
  usedTickets: 'used_tickets',
  usedSeats: 'used_seats',
  usedCount: 'used_count',
  // keep same-name fields: id, quantity, amount, source, time, date, status, block, seats, createdAt → created_at handled separately
};

const TICKET_FIELD_MAP: Record<string, string> = {
  ticketId: 'ticket_id',
  bookingId: 'booking_id',
  bookingDocId: 'booking_doc_id',
  ticketIndex: 'ticket_index',
  totalTickets: 'total_tickets',
  showId: 'show_id',
  eventId: 'event_id',
  eventName: 'event_name',
  committeeId: 'committee_id',
  committeeName: 'committee_name',
  ticketTypeId: 'ticket_type_id',
  ticketTypeName: 'ticket_type_name',
  seatIndex: 'seat_index',
  seatCount: 'seat_count',
  assignedGate: 'assigned_gate',
  customerName: 'customer_name',
  customerPhone: 'customer_phone',
  serialNumber: 'serial_number',
  qrToken: 'qr_token',
  unitPrice: 'unit_price',
  scannedAt: 'scanned_at',
  scannedBy: 'scanned_by',
  scannerMemberId: 'scanner_member_id',
  scannerMemberName: 'scanner_member_name',
  scanGateId: 'scan_gate_id',
  scanDate: 'scan_date',
  scanTime: 'scan_time',
  cancelledAt: 'cancelled_at',
};

const SEAT_FIELD_MAP: Record<string, string> = {
  seatId: 'seat_id',
  showId: 'show_id',
  eventId: 'event_id',
  committeeId: 'committee_id',
  committeeName: 'committee_name',
  blockId: 'block_id',
  rowId: 'row_id',
  seatNumber: 'seat_number',
  seatLabel: 'seat_label',
  ticketTypeId: 'ticket_type_id',
  reservedBy: 'reserved_by',
  reservedAt: 'reserved_at',
  bookedAt: 'booked_at',
};

const EVENT_FIELD_MAP: Record<string, string> = {
  eventTitle: 'event_title',
  committeeId: 'committee_id',
  committeeName: 'committee_name',
  committeeLocation: 'committee_location',
  partyName: 'party_name',
  saleMode: 'sale_mode',
  startTime: 'start_time',
  endTime: 'end_time',
  entryTime: 'entry_time',
  eventTime: 'event_time',
  additionalBanners: 'additional_banners',
  musicDirector: 'music_director',
  trailerUrl: 'trailer_url',
  imageUrl: 'image_url',
  showId: 'show_id',
  eventId: 'event_id',
  dayOfMonth: 'day_of_month',
  totalCapacity: 'total_capacity',
  ticketsSold: 'tickets_sold',
  totalRevenue: 'total_revenue',
  // Common legacy / form aliases
  about: 'description',
  location: 'venue',
  name: 'committee_name',
  organizationName: 'organizer',
  banner: 'poster',
  banners: 'additional_banners',
  committee: 'committee_name',
};

const SCANNER_FIELD_MAP: Record<string, string> = {
  scannerId: 'scanner_id',
  approvalStatus: 'approval_status',
  accountStatus: 'account_status',
  profilePhoto: 'profile_photo',
  gateId: 'gate_id',
  eventId: 'event_id',
  totalScans: 'total_scans',
  lastScanAt: 'last_scan_at',
};

const ENTRY_FIELD_MAP: Record<string, string> = {
  eventId: 'event_id',
  scannerId: 'scanner_id',
  memberId: 'member_id',
  scannerName: 'scanner_name',
  gateId: 'gate_id',
  ticketId: 'ticket_id',
  bookingId: 'booking_id',
  ticketNumber: 'ticket_number',
  entryStatus: 'entry_status',
  scanResult: 'scan_result',
  scannedAt: 'scanned_at',
  audienceName: 'audience_name',
  ticketType: 'ticket_type',
  previousEntryTime: 'previous_entry_time',
  previousScannerId: 'previous_scanner_id',
  previousScannerName: 'previous_scanner_name',
  previousGateId: 'previous_gate_id',
  bookingSource: 'booking_source',
  scanDate: 'scan_date',
  scanTime: 'scan_time',
};

const GATE_FIELD_MAP: Record<string, string> = {
  eventId: 'event_id',
};

const TICKET_TYPE_FIELD_MAP: Record<string, string> = {
  eventId: 'event_id',
  showId: 'show_id',
  displayOrder: 'display_order',
};

const AUDIT_FIELD_MAP: Record<string, string> = {
  performedBy: 'performed_by',
  targetId: 'target_id',
  metadata: 'metadata',
  timestamp: 'timestamp',
};

const SETTINGS_FIELD_MAP: Record<string, string> = {
  updatedAt: 'updated_at',
  updatedBy: 'updated_by',
};

function toSnakeCase(s: string): string {
  return s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

function applyMap(data: Record<string, unknown>, map: Record<string, string>): Record<string, unknown> {
  const cleaned = sbCleanRow(data);
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(cleaned)) {
    const mapped = map[key] || toSnakeCase(key); // auto camelCase → snake_case
    out[mapped] = val;
  }
  // createdAt → created_at
  if (out.createdAt !== undefined) {
    out.created_at = out.createdAt;
    delete out.createdAt;
  }
  if (out.updatedAt !== undefined && out.updated_at === undefined) {
    out.updated_at = out.updatedAt;
    delete out.updatedAt;
  }
  // Firestore clears optional timestamps with ''. PostgREST rejects '' for
  // timestamptz columns and discards the whole update, so map them to NULL.
  for (const [key, val] of Object.entries(out)) {
    if (val === '' && key.endsWith('_at')) out[key] = null;
  }
  return out;
}

// ─── Mapped upsert helpers (call these from firestore.ts) ────────

const BOOKING_RESERVATION_STATUSES = new Set(['Confirmed', 'Cancelled', 'Pending']);

const BOOKING_COLUMNS = new Set([
  'id',
  'ticket_number',
  'event_id',
  'event_name',
  'customer_name',
  'customer_phone',
  'customer_email',
  'user_id',
  'ticket_type_id',
  'ticket_type_name',
  'quantity',
  'unit_price',
  'amount',
  'source',
  'counter_name',
  'payment_method',
  'transaction_id',
  'date',
  'time',
  'status',
  'booking_status',
  'assigned_gate',
  'block',
  'seats',
  'seat_number',
  'seat_count',
  'used_tickets',
  'used_seats',
  'used_count',
  'entered_count',
  'remaining_count',
  'used_at',
  'ticket_amount',
  'base_amount',
  'convenience_fee',
  'gst_on_convenience_fee',
  'platform_charge',
  'total_fees',
  'final_customer_amount',
  'payment_status',
  'payment_channel',
  'gateway_transaction_id',
  'payment_date',
  'ticket_ids',
  'other_charges',
  'gateway_fee',
  'actual_cost',
  'profit',
  'created_at',
  'updated_at',
  'show_id',
  'booking_id',
  'booking_date',
  'booking_time',
  'total_amount',
]);

/** Drop/normalize fields that the Supabase bookings table cannot accept. */
function cleanBookingRow(mapped: Record<string, unknown>): Record<string, unknown> {
  // booking_status only tracks the reservation; check-in lives in status/used_*.
  if (
    typeof mapped.booking_status === 'string' &&
    !BOOKING_RESERVATION_STATUSES.has(mapped.booking_status)
  ) {
    delete mapped.booking_status;
  }
  for (const key of Object.keys(mapped)) {
    if (!BOOKING_COLUMNS.has(key)) delete mapped[key];
  }
  return mapped;
}

export function sbMirrorBooking(data: Record<string, unknown>): void {
  const mapped = cleanBookingRow(applyMap(data, BOOKING_FIELD_MAP));
  if (mapped.payment_method) {
    try {
      mapped.payment_method = resolveCanonicalPaymentMethod(String(mapped.payment_method));
    } catch (e) {
      // The column has a CHECK constraint, so leaving the raw value would reject the
      // whole mirrored row. 'Other' is always valid.
      console.warn('sbMirrorBooking payment_method normalization warning:', e);
      mapped.payment_method = 'Other';
    }
  }
  sbUpsert('bookings', mapped);
}

export function sbMirrorBookingUpdate(id: string, data: Record<string, unknown>): void {
  if (!id || Object.keys(data).length === 0) return;
  const mapped = cleanBookingRow(applyMap(data, BOOKING_FIELD_MAP));
  if (mapped.payment_method) {
    try {
      mapped.payment_method = resolveCanonicalPaymentMethod(String(mapped.payment_method));
    } catch (e) {
      console.warn('sbMirrorBookingUpdate payment_method normalization warning:', e);
      mapped.payment_method = 'Other';
    }
  }
  Promise.resolve(
    sb.from('bookings')
      .update(mapped)
      .or(`id.eq.${id},ticket_number.eq.${id}`)
  )
    .then(({ error }) => {
      if (error) logFail('bookings', `updateBooking (${id})`, error.message);
    })
    .catch((err: any) => logFail('bookings', `updateBooking (${id})`, err?.message || String(err)));
}

export function sbMirrorTicket(data: Record<string, unknown>): void {
  sbUpsert('tickets', applyMap(data, TICKET_FIELD_MAP));
}

export function sbMirrorTicketUpdate(id: string, data: Record<string, unknown>): void {
  if (!id || Object.keys(data).length === 0) return;
  const mapped = applyMap(data, TICKET_FIELD_MAP);
  Promise.resolve(
    sb.from('tickets')
      .update(mapped)
      .or(`id.eq.${id},ticket_id.eq.${id},serial_number.eq.${id},qr_token.eq.${id}`)
  )
    .then(({ error }) => {
      if (error) logFail('tickets', `updateTicket (${id})`, error.message);
    })
    .catch((err: any) => logFail('tickets', `updateTicket (${id})`, err?.message || String(err)));
}

// Public seats table columns. PostgREST rejects the whole upsert when any
// payload key is not a real column, so unknown fields must be dropped here.
const SEAT_COLUMNS = new Set([
  'id',
  'seat_id',
  'show_id',
  'event_id',
  'block',
  'block_id',
  'row',
  'row_id',
  'number',
  'seat_number',
  'seat_label',
  'status',
  'price',
  'ticket_type_id',
  'booking_id',
  'reserved_by',
  'reserved_at',
  'booked_at',
  'created_at',
  'updated_at',
]);

function cleanSeatRow(mapped: Record<string, unknown>): Record<string, unknown> {
  for (const key of Object.keys(mapped)) {
    if (!SEAT_COLUMNS.has(key)) delete mapped[key];
  }
  return mapped;
}

export function sbMirrorSeat(data: Record<string, unknown>): Promise<MirrorResult> {
  return sbUpsert('seats', cleanSeatRow(applyMap(data, SEAT_FIELD_MAP)));
}

export function sbMirrorSeatMany(rows: Record<string, unknown>[]): Promise<MirrorResult> {
  return sbUpsertMany('seats', rows.map((r) => cleanSeatRow(applyMap(r, SEAT_FIELD_MAP))));
}

/**
 * Seat rows already stored in Supabase for one block/row of an event.
 * Used to repair drift: a seat that exists in Firestore but not in
 * Supabase can be re-mirrored without touching seats that are already
 * booked on the customer side.
 */
export async function sbFetchSeatRow(
  eventId: string,
  blockId: string,
  rowId: string
): Promise<{ ok: boolean; rows: { seatNumber: number; status: string }[] }> {
  const { data, error } = await sb
    .from('seats')
    .select('seat_number,status')
    .eq('event_id', eventId)
    .eq('block_id', blockId.trim().toUpperCase())
    .eq('row_id', rowId.trim().toUpperCase());
  if (error) {
    logFail('seats', `fetchSeatRow (${blockId}-${rowId})`, error.message);
    return { ok: false, rows: [] };
  }
  return {
    ok: true,
    rows: (data || []).map((r: { seat_number: number; status: string }) => ({
      seatNumber: Number(r.seat_number),
      status: String(r.status || 'available'),
    })),
  };
}

export function sbMirrorSeatUpdate(
  id: string,
  data: Record<string, unknown>,
  showId?: string
): void {
  const mapped = cleanSeatRow(applyMap(data, SEAT_FIELD_MAP));
  const sk = id.trim().toUpperCase();
  const prefixed = showId ? `${showId}_${sk}` : '';
  const filter = prefixed
    ? `id.eq.${sk},seat_id.eq.${sk},id.eq.${prefixed}`
    : `id.eq.${sk},seat_id.eq.${sk}`;

  // Scoped to the event: `seat_id` is not event-unique, so an unscoped
  // update would also change the same seat of every other show.
  let query = sb.from('seats').update(mapped);
  if (showId) query = query.eq('event_id', showId);

  Promise.resolve(query.or(filter))
    .then(({ error }) => {
      if (error) logFail('seats', 'updateSeat', error.message);
    })
    .catch((err: any) => logFail('seats', 'updateSeat', err?.message || String(err)));
}

/**
 * Awaited seat status update for the Supabase-primary seat flow.
 * Same event-scoped matching as sbMirrorSeatUpdate, but reports the result
 * so counter bookings can verify the claim instead of fire-and-forgetting.
 */
export async function sbSeatUpdateSync(
  id: string,
  data: Record<string, unknown>,
  showId?: string
): Promise<MirrorResult> {
  const mapped = cleanSeatRow(applyMap(data, SEAT_FIELD_MAP));
  const sk = id.trim().toUpperCase();
  const prefixed = showId ? `${showId}_${sk}` : '';
  const filter = prefixed
    ? `id.eq.${sk},seat_id.eq.${sk},id.eq.${prefixed}`
    : `id.eq.${sk},seat_id.eq.${sk}`;

  let query = sb.from('seats').update(mapped);
  if (showId) query = query.eq('event_id', showId);

  try {
    const { error } = await Promise.resolve(query.or(filter));
    if (error) {
      logFail('seats', 'updateSeatSync', error.message);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err: any) {
    const message = err?.message || String(err);
    logFail('seats', 'updateSeatSync', message);
    return { ok: false, error: message };
  }
}

/** Delete an entire row of seats for an event from Supabase */
export function sbMirrorDeleteSeatRow(
  eventId: string,
  blockId: string,
  rowId: string
): void {
  const b = blockId.trim().toUpperCase();
  const r = rowId.trim().toUpperCase();
  Promise.resolve(
    sb.from('seats')
      .delete()
      .eq('event_id', eventId)
      .eq('block_id', b)
      .eq('row_id', r)
  )
    .then(({ error }) => {
      if (error) logFail('seats', `deleteSeatRow (${b}-${r})`, error.message);
    })
    .catch((err: any) => logFail('seats', `deleteSeatRow (${b}-${r})`, err?.message || String(err)));
}

/**
 * Delete a specific seat by key for an event from Supabase.
 * Scoped to the event: `seat_id` is not event-unique, so an unscoped
 * delete would also remove the same seat of every other show.
 */
export function sbMirrorDeleteSeat(showId: string, seatKey: string): void {
  const sk = seatKey.trim().toUpperCase();
  const prefixed = `${showId}_${sk}`;
  Promise.resolve(
    sb.from('seats')
      .delete()
      .eq('event_id', showId)
      .or(`id.eq.${sk},seat_id.eq.${sk},id.eq.${prefixed}`)
  )
    .then(({ error }) => {
      if (error) logFail('seats', `deleteSeat (${sk})`, error.message);
    })
    .catch((err: any) => logFail('seats', `deleteSeat (${sk})`, err?.message || String(err)));
}

const VALID_EVENT_COLUMNS = new Set([
  'id',
  'title',
  'subtitle',
  'event_title',
  'committee_id',
  'committee_name',
  'committee_location',
  'party_name',
  'language',
  'audience',
  'sale_mode',
  'date',
  'day',
  'time',
  'entry_time',
  'start_time',
  'end_time',
  'duration',
  'venue',
  'address',
  'city',
  'phone',
  'status',
  'poster',
  'additional_banners',
  'actors',
  'writer',
  'director',
  'music_director',
  'singer',
  'trailer_url',
  'total_capacity',
  'tickets_sold',
  'total_revenue',
  'organizer',
  'description',
  'created_at',
  'updated_at',
  'image_url',
  'show_id',
  'event_id',
  'year',
  'month',
  'day_of_month',
  'event_time',
]);

function cleanEventRow(data: Record<string, unknown>): Record<string, unknown> {
  const mapped = applyMap(data, EVENT_FIELD_MAP);

  // Address & venue fallback
  if (!mapped.venue && mapped.address) mapped.venue = mapped.address;
  if (!mapped.address && mapped.venue) mapped.address = mapped.venue;

  // Format date if year, month, day_of_month are present
  const mNames: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  };
  if (mapped.year && mapped.month && mapped.day_of_month) {
    const mo = String(mapped.month).toLowerCase().slice(0, 3);
    const mm = mNames[mo];
    const dd = String(mapped.day_of_month).padStart(2, '0');
    if (mm) {
      mapped.date = `${mapped.year}-${mm}-${dd}`;
    }
  }

  // Filter out any columns NOT in VALID_EVENT_COLUMNS
  const safe: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(mapped)) {
    if (VALID_EVENT_COLUMNS.has(k)) {
      safe[k] = v;
    }
  }
  return safe;
}

export function sbMirrorEvent(data: Record<string, unknown>): void {
  sbUpsert('events', cleanEventRow(data));
}

export function sbMirrorEventUpdate(id: string, data: Record<string, unknown>): void {
  sbUpdate('events', id, cleanEventRow(data));
}

export function sbMirrorTicketType(data: Record<string, unknown>): void {
  sbUpsert('ticket_types', applyMap(data, TICKET_TYPE_FIELD_MAP));
}

export function sbMirrorTicketTypeUpdate(id: string, data: Record<string, unknown>): void {
  sbUpdate('ticket_types', id, applyMap(data, TICKET_TYPE_FIELD_MAP));
}

export function sbMirrorScannerMember(data: Record<string, unknown>): void {
  sbUpsert('scanner_members', applyMap(data, SCANNER_FIELD_MAP));
}

export function sbMirrorScannerMemberUpdate(id: string, data: Record<string, unknown>): void {
  sbUpdate('scanner_members', id, applyMap(data, SCANNER_FIELD_MAP));
}

const ENTRY_COLUMNS = new Set([
  'id',
  'entry_key',
  'ticket_id',
  'event_id',
  'scanner_id',
  'member_id',
  'scanner_name',
  'gate_id',
  'entry_status',
  'scan_result',
  'scanned_at',
  'scan_date',
  'scan_time',
  'booking_id',
  'audience_name',
  'persons',
  'ticket_type',
  'booking_source',
  'previous_entry_time',
  'previous_scanner_id',
  'previous_scanner_name',
  'previous_gate_id',
  'ticket_number',
  'base_ticket_id',
  'seat',
  'created_at',
]);

/** `previous_entry_time` is a timestamptz column; clock strings must not be sent. */
function cleanEntryRow(mapped: Record<string, unknown>): Record<string, unknown> {
  if (!mapped.ticket_id && mapped.ticket_number) {
    mapped.ticket_id = mapped.ticket_number;
  }
  if (!mapped.entry_status) {
    mapped.entry_status = mapped.status === 'entered' ? 'entered' : 'entered';
  }
  if (!mapped.scan_result) {
    mapped.scan_result = mapped.entry_status === 'entered' ? 'SUCCESS' : 'INVALID';
  }
  const previous = mapped.previous_entry_time;
  if (previous !== undefined && previous !== null) {
    const parsed = Date.parse(String(previous));
    if (Number.isNaN(parsed)) mapped.previous_entry_time = null;
  }
  for (const key of Object.keys(mapped)) {
    if (!ENTRY_COLUMNS.has(key)) delete mapped[key];
  }
  return mapped;
}

export function sbMirrorTicketEntry(data: Record<string, unknown>): void {
  sbUpsert('ticket_entries', cleanEntryRow(applyMap(data, ENTRY_FIELD_MAP)));
}

export function sbMirrorTicketEntryUpdate(id: string, data: Record<string, unknown>): void {
  sbUpdate('ticket_entries', id, cleanEntryRow(applyMap(data, ENTRY_FIELD_MAP)));
}

export function sbMirrorGate(data: Record<string, unknown>): void {
  sbUpsert('gates', applyMap(data, GATE_FIELD_MAP));
}

export function sbMirrorGateUpdate(id: string, data: Record<string, unknown>): void {
  sbUpdate('gates', id, applyMap(data, GATE_FIELD_MAP));
}

export function sbMirrorCounter(data: Record<string, unknown>): void {
  sbUpsert('counters', applyMap(data, {}));
}

export function sbMirrorCounterUpdate(id: string, data: Record<string, unknown>): void {
  sbUpdate('counters', id, applyMap(data, {}));
}

export function sbMirrorBlockCategories(rows: Record<string, unknown>[]): void {
  const cleaned = rows.map((r, index) => {
    const raw = sbCleanRow(r);
    return {
      id: raw.id,
      name: raw.name || raw.id,
      enabled: raw.online === true,
      online: raw.online === true,
      counter: raw.counter === true || raw.online === false,
      builtin: raw.builtin !== false,
      display_order: typeof raw.display_order === 'number' ? raw.display_order : (typeof raw.order === 'number' ? raw.order + 1 : index + 1),
      updated_at: new Date().toISOString(),
    };
  });
  sbUpsertMany('block_categories', cleaned);
}

/**
 * Fetch all block categories directly from Supabase (source of truth).
 */
export async function sbFetchBlockCategories(): Promise<any[]> {
  const { data, error } = await sb
    .from('block_categories')
    .select('*')
    .order('display_order', { ascending: true });

  if (error) {
    console.error('[Supabase] sbFetchBlockCategories error:', error);
    throw new Error(error.message || 'Failed to fetch block categories from Supabase');
  }

  return (data || []).map((r) => ({
    id: r.id,
    name: r.name || r.id,
    enabled: r.online === true,
    online: r.online === true,
    counter: r.counter === true || r.online === false,
    builtin: r.builtin !== false,
    order: (r.display_order ?? 1) - 1,
    ...(r.zone === 'left' || r.zone === 'front' || r.zone === 'right' ? { zone: r.zone } : {}),
    ...(r.code ? { code: r.code } : {}),
    ...(r.status ? { status: r.status } : {}),
    ...(Array.isArray(r.prices) ? { prices: r.prices } : {}),
  }));
}

/**
 * Update a block category's selling channel in Supabase.
 * - mode = 'online'  => online: true,  counter: false, enabled: true
 * - mode = 'counter' => online: false, counter: true,  enabled: false
 */
export async function sbUpdateBlockChannel(
  id: string,
  mode: 'online' | 'counter'
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const isOnline = mode === 'online';
    const payload = {
      online: isOnline,
      counter: !isOnline,
      enabled: isOnline,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await sb
      .from('block_categories')
      .update(payload)
      .eq('id', id)
      .select()
      .maybeSingle();

    if (error) {
      console.error(`[Supabase] sbUpdateBlockChannel for ${id} failed:`, error);
      return { success: false, error: error.message };
    }

    // Broadcast instant update across customer web, APK & admin tabs
    try {
      const channel = sb.channel('block_categories_broadcast');
      channel.send({
        type: 'broadcast',
        event: 'channel_update',
        payload: { id, mode, online: isOnline, counter: !isOnline },
      });
    } catch (bcErr) {
      console.warn('[Supabase] Broadcast channel_update notice:', bcErr);
    }

    return { success: true, data };
  } catch (err: any) {
    console.error(`[Supabase] sbUpdateBlockChannel exception for ${id}:`, err);
    return { success: false, error: err?.message || 'Network error updating block channel' };
  }
}

/**
 * Update a block category's display name in Supabase.
 */
export async function sbUpdateBlockName(
  id: string,
  name: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await sb
      .from('block_categories')
      .update({ name, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) {
      return { success: false, error: error.message };
    }

    try {
      const channel = sb.channel('block_categories_broadcast');
      channel.send({
        type: 'broadcast',
        event: 'name_update',
        payload: { id, name },
      });
    } catch {}

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update block name' };
  }
}

/**
 * Save all block categories (batch upsert) to Supabase.
 */
export async function sbSaveAllBlockCategories(
  blocks: { id: string; name: string; online: boolean; counter: boolean; builtin?: boolean }[]
): Promise<{ success: boolean; error?: string }> {
  try {
    const rows = blocks.map((b, index) => ({
      id: b.id,
      name: b.name || b.id,
      enabled: b.online === true,
      online: b.online === true,
      counter: b.counter === true || b.online === false,
      builtin: b.builtin !== false,
      display_order: index + 1,
      updated_at: new Date().toISOString(),
    }));

    const { error } = await sb.from('block_categories').upsert(rows);
    if (error) throw error;

    try {
      const channel = sb.channel('block_categories_broadcast');
      channel.send({
        type: 'broadcast',
        event: 'categories_changed',
        payload: { count: rows.length },
      });
    } catch {}

    return { success: true };
  } catch (err: any) {
    console.error('[Supabase] sbSaveAllBlockCategories error:', err);
    return { success: false, error: err?.message || 'Failed to save block categories' };
  }
}

/**
 * Realtime subscription to Supabase block categories changes.
 */
export function sbSubscribeBlockCategories(onChange: () => void): () => void {
  const channelName = `sb_block_cats_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const channel = sb.channel(channelName);

  channel
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'block_categories' },
      () => {
        onChange();
      }
    )
    .on('broadcast', { event: 'channel_update' }, () => {
      onChange();
    })
    .on('broadcast', { event: 'name_update' }, () => {
      onChange();
    })
    .on('broadcast', { event: 'categories_changed' }, () => {
      onChange();
    })
    .subscribe();

  return () => {
    try {
      sb.removeChannel(channel);
    } catch {}
  };
}

export function sbMirrorSettings(docId: string, data: Record<string, unknown>): void {
  if (!docId || !data || Object.keys(data).length === 0) return;
  const cleaned = sbCleanRow(data);

  // The Supabase settings table stores arbitrary documents inside a JSONB `data` column,
  // with top-level metadata columns: id, key, data, description, updated_by, updated_at
  const isWrapped =
    cleaned.data !== undefined &&
    typeof cleaned.data === 'object' &&
    cleaned.data !== null &&
    !Array.isArray(cleaned.data) &&
    Object.keys(cleaned).every((k) =>
      ['id', 'key', 'data', 'description', 'updated_by', 'updatedBy', 'updated_at', 'updatedAt', 'created_at', 'createdAt'].includes(k)
    );

  const payloadData = isWrapped ? (cleaned.data as Record<string, unknown>) : cleaned;

  const description =
    typeof cleaned.description === 'string'
      ? cleaned.description
      : typeof payloadData.description === 'string'
        ? (payloadData.description as string)
        : typeof payloadData.name === 'string'
          ? (payloadData.name as string)
          : null;

  const updatedBy =
    (typeof cleaned.updatedBy === 'string' ? cleaned.updatedBy : undefined) ||
    (typeof cleaned.updated_by === 'string' ? cleaned.updated_by : undefined) ||
    (typeof payloadData.updatedBy === 'string' ? (payloadData.updatedBy as string) : undefined) ||
    (typeof payloadData.updated_by === 'string' ? (payloadData.updated_by as string) : undefined) ||
    null;

  const updatedAt =
    (cleaned.updatedAt ||
      cleaned.updated_at ||
      payloadData.updatedAt ||
      payloadData.updated_at ||
      new Date().toISOString()) as string;

  const row: Record<string, unknown> = {
    id: docId,
    key: docId,
    data: payloadData,
    description,
    updated_by: updatedBy,
    updated_at: updatedAt,
  };

  sbUpsert('settings', row);
}

const AUDIT_COLUMNS = new Set([
  'id',
  'action',
  'performed_by',
  'target_id',
  'timestamp',
  'metadata',
]);

function cleanAuditRow(mapped: Record<string, unknown>): Record<string, unknown> {
  for (const key of Object.keys(mapped)) {
    if (!AUDIT_COLUMNS.has(key)) delete mapped[key];
  }
  return mapped;
}

export function sbMirrorAuditLog(data: Record<string, unknown>): void {
  sbUpsert('audit_logs', cleanAuditRow(applyMap(data, AUDIT_FIELD_MAP)));
}

export function sbMirrorDelete(table: string, id: string): void {
  sbDelete(table, id);
}

export { sb, sb as supabase };
