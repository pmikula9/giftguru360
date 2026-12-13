/**
 * App-wide hard cap on paid API spend (Grok + optional shopping).
 * Not per visitor — one shared daily budget for the whole app.
 *
 * Reserves a conservative estimate before a gift search starts so concurrent
 * requests cannot overrun the cap. Actual token costs are recorded when
 * responses include usage; otherwise the reserved estimate is charged.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import { sql } from "@/lib/db";

/** Hard daily cap for the whole app (USD). */
export const DAILY_SPEND_CAP_USD = 2;

/**
 * Conservative reserve per gift search (USD). Covers invent + web_search +
 * verify on grok-4.7; prefer under-running the day over overspending.
 */
export const SEARCH_RESERVE_USD = 0.25;

const CAP_MICROS = Math.round(DAILY_SPEND_CAP_USD * 1_000_000);
const SEARCH_RESERVE_MICROS = Math.round(SEARCH_RESERVE_USD * 1_000_000);

/** grok-4.7 short-context rates (USD per 1M tokens). */
const GROK_INPUT_PER_M = 2;
const GROK_OUTPUT_PER_M = 6;
const GROK_CACHED_PER_M = 0.5;

type SpendCtx = { actualMicros: number };
const spendAls = new AsyncLocalStorage<SpendCtx>();

type DayRow = { spent_micros: string | number; reserved_micros: string | number };

/** In-memory mirror so local/dev still caps when Postgres isn’t set. */
const memoryByDay = new Map<
  string,
  { spentMicros: number; reservedMicros: number }
>();

function utcDayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function toMicros(value: string | number | undefined): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, value);
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, n) : 0;
  }
  return 0;
}

function memoryGet(day: string) {
  const row = memoryByDay.get(day) ?? { spentMicros: 0, reservedMicros: 0 };
  memoryByDay.set(day, row);
  return row;
}

/** Drop older in-memory day rows so the map cannot grow forever. */
function pruneMemory(keepDay: string): void {
  for (const key of memoryByDay.keys()) {
    if (key !== keepDay) memoryByDay.delete(key);
  }
}

export function usdToMicros(usd: number): number {
  return Math.max(0, Math.round(usd * 1_000_000));
}

export function microsToUsd(micros: number): number {
  return micros / 1_000_000;
}

/**
 * Estimate cost from a Grok usage object (chat completions or responses).
 * Unknown shapes contribute 0 — reserve estimate still covers the search.
 */
export function estimateGrokUsageMicros(usage: unknown): number {
  if (!usage || typeof usage !== "object") return 0;
  const u = usage as Record<string, unknown>;
  const input =
    num(u.prompt_tokens) ||
    num(u.input_tokens) ||
    num((u.input_tokens_details as Record<string, unknown> | undefined)?.total);
  const output =
    num(u.completion_tokens) ||
    num(u.output_tokens) ||
    num((u.output_tokens_details as Record<string, unknown> | undefined)?.total);
  const cached =
    num(u.cached_tokens) ||
    num((u.prompt_tokens_details as Record<string, unknown> | undefined)?.cached_tokens) ||
    num((u.input_tokens_details as Record<string, unknown> | undefined)?.cached_tokens);

  const billableInput = Math.max(0, input - cached);
  const usd =
    (billableInput / 1_000_000) * GROK_INPUT_PER_M +
    (cached / 1_000_000) * GROK_CACHED_PER_M +
    (output / 1_000_000) * GROK_OUTPUT_PER_M;
  return usdToMicros(usd);
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}

/** Record observed Grok usage into the active gift-search spend context. */
export function noteGrokUsage(usage: unknown): void {
  const ctx = spendAls.getStore();
  if (!ctx) return;
  ctx.actualMicros += estimateGrokUsageMicros(usage);
}

/** Rough charge when a shopping API lookup runs (key usually unset). */
export function noteShoppingLookup(): void {
  const ctx = spendAls.getStore();
  if (!ctx) return;
  // Rainforest/SerpAPI calls are typically a few cents; pad conservatively.
  ctx.actualMicros += usdToMicros(0.02);
}

export type SpendReservation = {
  day: string;
  reservedMicros: number;
};

/**
 * Reserve budget for one gift search. Returns null when the daily cap would
 * be exceeded (spent + reserved + this reserve > $2).
 */
export async function reserveGiftSearchSpend(
  reserveMicros: number = SEARCH_RESERVE_MICROS,
): Promise<SpendReservation | null> {
  const day = utcDayKey();
  pruneMemory(day);
  const reserve = Math.max(0, Math.round(reserveMicros));

  try {
    const rows = await sql<DayRow>(
      `insert into api_daily_spend (day_utc, spent_micros, reserved_micros)
       values ($1::date, 0, $2)
       on conflict (day_utc) do update
         set reserved_micros = api_daily_spend.reserved_micros + $2,
             updated_at = now()
       where api_daily_spend.spent_micros + api_daily_spend.reserved_micros + $2 <= $3
       returning spent_micros, reserved_micros`,
      [day, reserve, CAP_MICROS],
    );
    if (rows.length === 0) return null;
    // Keep memory in sync for dual-path settle.
    const mem = memoryGet(day);
    mem.reservedMicros += reserve;
    return { day, reservedMicros: reserve };
  } catch (error) {
    // Local PGlite / missing migration / blip — fall back to memory only.
    console.error("Daily spend reserve (db) failed; using memory", error);
    const mem = memoryGet(day);
    if (mem.spentMicros + mem.reservedMicros + reserve > CAP_MICROS) return null;
    mem.reservedMicros += reserve;
    return { day, reservedMicros: reserve };
  }
}

/**
 * Convert a reservation into spent micros and free unused reserve.
 * Prefer measured Grok usage when present; otherwise charge the reserve.
 */
export async function settleGiftSearchSpend(
  reservation: SpendReservation,
  actualMicros?: number,
): Promise<void> {
  // Never charge more than reserved — keeps spent+reserved under the hard cap.
  const charge =
    actualMicros != null && actualMicros > 0
      ? Math.min(actualMicros, reservation.reservedMicros)
      : reservation.reservedMicros;
  const release = reservation.reservedMicros;

  const mem = memoryGet(reservation.day);
  mem.reservedMicros = Math.max(0, mem.reservedMicros - release);
  mem.spentMicros += charge;

  try {
    await sql(
      `update api_daily_spend
       set reserved_micros = greatest(0, reserved_micros - $2),
           spent_micros = spent_micros + $3,
           updated_at = now()
       where day_utc = $1::date`,
      [reservation.day, release, charge],
    );
  } catch (error) {
    console.error("Daily spend settle (db) failed; memory kept", error);
  }
}

/** Release a reservation without charging (validation errors before paid work). */
export async function releaseGiftSearchSpend(
  reservation: SpendReservation,
): Promise<void> {
  const mem = memoryGet(reservation.day);
  mem.reservedMicros = Math.max(
    0,
    mem.reservedMicros - reservation.reservedMicros,
  );

  try {
    await sql(
      `update api_daily_spend
       set reserved_micros = greatest(0, reserved_micros - $2),
           updated_at = now()
       where day_utc = $1::date`,
      [reservation.day, reservation.reservedMicros],
    );
  } catch (error) {
    console.error("Daily spend release (db) failed; memory kept", error);
  }
}

/**
 * Run paid gift-search work with a spend accumulator so Grok usage is charged
 * against the reservation.
 */
export async function withGiftSearchSpend<T>(
  reservation: SpendReservation,
  run: () => Promise<T>,
): Promise<T> {
  const ctx: SpendCtx = { actualMicros: 0 };
  try {
    const result = await spendAls.run(ctx, run);
    await settleGiftSearchSpend(reservation, ctx.actualMicros);
    return result;
  } catch (error) {
    await settleGiftSearchSpend(reservation, ctx.actualMicros);
    throw error;
  }
}
