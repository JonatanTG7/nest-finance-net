import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { getMyHouseholdId } from "@/lib/household";
import { todayISO } from "@/lib/dates";
import { mediaPath, signMedia, uploadPrivateMedia } from "@/lib/private-media";

export type Trip = Database["public"]["Tables"]["trips"]["Row"];
export type TripStatus = "upcoming" | "active" | "completed";

export function tripStatus(trip: Pick<Trip, "start_date" | "end_date">): TripStatus {
  const today = todayISO();
  if (today < trip.start_date) return "upcoming";
  if (today > trip.end_date) return "completed";
  return "active";
}

export const tripStatusLabel: Record<TripStatus, string> = {
  upcoming: "עתידי",
  active: "פעיל",
  completed: "הושלם",
};

export async function fetchTrips(): Promise<Trip[]> {
  const { data, error } = await supabase
    .from("trips")
    .select("*")
    .order("start_date", { ascending: false });
  if (error) throw error;
  return Promise.all((data ?? []).map(async (t) => ({ ...t, cover_image: await signMedia(t.cover_image, "trip-covers") })));
}

/**
 * Trips with RAW storage paths (no signed URLs) — for the data export.
 * A 1-hour signed URL is useless in a backup file; the stored path is.
 */
export async function fetchTripsRaw(): Promise<Trip[]> {
  const { data, error } = await supabase
    .from("trips")
    .select("*")
    .order("start_date", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Trip[];
}

export async function fetchTrip(id: string): Promise<Trip> {
  const { data, error } = await supabase.from("trips").select("*").eq("id", id).single();
  if (error) throw error;
  return { ...data, cover_image: await signMedia(data.cover_image, "trip-covers") };
}

export interface TripInput {
  name: string;
  country: string;
  cities: string | null;
  start_date: string;
  end_date: string;
  budget: number;
  currency: string;
  cover_image: string | null;
}

export async function createTrip(input: TripInput): Promise<string> {
  const household_id = await getMyHouseholdId();
  const { data, error } = await supabase
    .from("trips")
    .insert({ ...input, cover_image: input.cover_image ? mediaPath(input.cover_image, "trip-covers") : null, household_id })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

export async function updateTrip(id: string, input: TripInput): Promise<void> {
  const { error } = await supabase
    .from("trips")
    .update({ ...input, cover_image: input.cover_image ? mediaPath(input.cover_image, "trip-covers") : null, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function updateTripCurrency(id: string, currency: string): Promise<void> {
  const { error } = await supabase.from("trips").update({ currency, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}

/** Amount of a transaction in the trip's currency: original amount when currencies match, else converted from ILS. */
export function amountInTripCurrency(tx: { amount: number | string; currency: string; amount_ils: number | string }, tripCurrency: string, rateToIls: number | undefined): number | null {
  if (tx.currency === tripCurrency) return Number(tx.amount);
  if (tripCurrency === "ILS") return Number(tx.amount_ils);
  return rateToIls ? Number(tx.amount_ils) / rateToIls : null;
}

/** One row of a trip's per-category spending breakdown. */
export interface TripCategoryTotal {
  /** Category id, or "uncategorized" for transactions with no category. */
  key: string;
  name: string;
  color: string;
  amount: number;
  /** Share of the trip total, 0–100. */
  share: number;
}

export const UNCATEGORIZED_KEY = "uncategorized";
export const UNCATEGORIZED_LABEL = "ללא קטגוריה";
/** Neutral gray for uncategorized spending. */
export const UNCATEGORIZED_COLOR = "#9ca3af";

export type TripCategoryTx = {
  amount: number | string;
  currency: string;
  amount_ils: number | string;
  category: { id: string; name: string; color: string } | null;
};

/**
 * Per-category spending for a trip, using the same conversion as the
 * page total (amountInTripCurrency) and the same set of transactions —
 * income included, exactly like the total — so the rows always sum to
 * the page total. Transactions that fail conversion are excluded,
 * exactly like the total. Rows are sorted by amount, largest first.
 * Transactions with no category group under "ללא קטגוריה".
 */
export function computeTripCategoryTotals(
  txs: TripCategoryTx[],
  tripCurrency: string,
  rateToIls: number | undefined,
): { rows: TripCategoryTotal[]; total: number } {
  const byKey = new Map<string, TripCategoryTotal>();
  let total = 0;
  for (const tx of txs) {
    const amount = amountInTripCurrency(tx, tripCurrency, rateToIls);
    if (amount == null) continue;
    total += amount;
    const key = tx.category?.id ?? UNCATEGORIZED_KEY;
    const row = byKey.get(key) ?? {
      key,
      name: tx.category?.name ?? UNCATEGORIZED_LABEL,
      color: tx.category?.color ?? UNCATEGORIZED_COLOR,
      amount: 0,
      share: 0,
    };
    row.amount += amount;
    byKey.set(key, row);
  }
  const rows = [...byKey.values()].sort((a, b) => b.amount - a.amount);
  for (const row of rows) row.share = total > 0 ? (row.amount / total) * 100 : 0;
  return { rows, total };
}

export async function deleteTrip(id: string): Promise<void> {
  // transactions.trip_id is ON DELETE SET NULL — linked transactions stay,
  // they just stop being tagged to this trip.
  const { error } = await supabase.from("trips").delete().eq("id", id);
  if (error) throw error;
}

export async function uploadTripCover(file: File): Promise<string> {
  return uploadPrivateMedia(file, "trip-covers");
}

export interface TripSpending {
  totalIls: number;
  count: number;
  amounts: { amount: number; currency: string; amount_ils: number }[];
}

/** Sum of amount_ils for every transaction tagged to this trip. */
export async function fetchTripSpending(tripId: string): Promise<TripSpending> {
  const { data, error } = await supabase
    .from("transactions")
    .select("amount, currency, amount_ils")
    .eq("trip_id", tripId);
  if (error) throw error;
  const rows = data ?? [];
  return {
    totalIls: rows.reduce((s, r) => s + Number(r.amount_ils), 0),
    count: rows.length,
    amounts: rows,
  };
}

export function tripDurationDays(trip: Pick<Trip, "start_date" | "end_date">): number {
  const start = new Date(trip.start_date + "T00:00:00");
  const end = new Date(trip.end_date + "T00:00:00");
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1);
}
