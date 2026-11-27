"use server";

import { CleanError, cancelQuoteByToken, estimate, inServiceArea, requestQuote } from "@/lib/cleaning";

/** Server-calculated estimate for the live preview. The request recomputes it again when it is saved. */
export async function previewEstimate(input: { serviceTypeId: string; propertyTypeId: string; frequencyId: string; rooms: number; sizeM2: number; addOnIds: string[] }) {
  try {
    const e = await estimate(input);
    return { ok: true as const, priceCents: e.priceCents, durationMin: e.durationMin };
  } catch {
    return { ok: false as const };
  }
}

export async function checkPostcode(postcode: string) {
  if (postcode.replace(/\s+/g, "").length < 4) return null;
  return inServiceArea(postcode);
}

export type SubmitError = "name" | "email" | "address" | "area" | "notes" | "date" | "size" | "generic";
export type SubmitResult = { ok: true; token: string } | { ok: false; error: SubmitError };

export async function submitRequest(input: Record<string, unknown>): Promise<SubmitResult> {
  try {
    const q = await requestQuote(input);
    return { ok: true, token: q.token };
  } catch (e) {
    if (e instanceof CleanError) {
      if (e.code === "NO_AREA") return { ok: false, error: "area" };
      if (e.code === "BAD_NOTES") return { ok: false, error: "notes" };
      if (e.code === "BAD_DATE") return { ok: false, error: "date" };
      if (e.code === "INVALID" || e.code === "NOT_FOUND") {
        if (String(input.customerName ?? "").trim().length < 2) return { ok: false, error: "name" };
        if (!/^\S+@\S+\.\S+$/.test(String(input.customerEmail ?? "").trim())) return { ok: false, error: "email" };
        if (String(input.addressLine ?? "").trim().length < 3 || String(input.postcode ?? "").trim().length < 3 || String(input.city ?? "").trim().length < 2) return { ok: false, error: "address" };
        return { ok: false, error: "size" };
      }
    }
    console.error("submitRequest failed", e);
    return { ok: false, error: "generic" };
  }
}

export async function cancelRequest(token: string) {
  try {
    await cancelQuoteByToken(token);
    return { ok: true as const };
  } catch {
    return { ok: false as const };
  }
}
