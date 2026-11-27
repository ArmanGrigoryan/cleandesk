"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { CleanError, assignTeam, cancelQuote, cancelSeries, moveJob, scheduleQuote, sendQuote } from "@/lib/cleaning";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import type { JobStatus } from "@/lib/rules";

// Every mutation re-checks the session on the server. Hiding buttons in the UI is not authorization.
// Business-rule errors are sent back to the page as ?err=CODE (&date=...) so the dispatcher sees a clear message.

async function log(actor: string, action: string, entity: string, entityId?: string, detail?: string) {
  await db.activityLog.create({ data: { actor, action, entity, entityId, detail } });
}

function fail(lang: string, back: string, e: unknown): never {
  if (e instanceof CleanError) redirect(`/${lang}/admin/${back}${back.includes("?") ? "&" : "?"}err=${e.code}${e.detail ? `&date=${encodeURIComponent(e.detail)}` : ""}`);
  throw e;
}

export async function sendQuoteAction(lang: string, quoteId: string, formData: FormData) {
  const user = await requireUser(lang);
  const raw = String(formData.get("price") ?? "").trim();
  try {
    await sendQuote(quoteId, user.email, raw === "" ? undefined : Math.round(Number(raw) * 100));
  } catch (e) {
    fail(lang, "requests", e);
  }
  revalidatePath(`/${lang}/admin`, "layout");
}

export async function scheduleAction(lang: string, quoteId: string, formData: FormData) {
  const user = await requireUser(lang);
  const time = /^(\d{1,2}):(\d{2})$/.exec(String(formData.get("time") ?? ""));
  const teamId = String(formData.get("teamId") ?? "");
  try {
    await scheduleQuote(quoteId, { date: String(formData.get("date") ?? ""), startMin: time ? Number(time[1]) * 60 + Number(time[2]) : -1, teamId: teamId || undefined }, user.email);
  } catch (e) {
    fail(lang, "requests", e);
  }
  revalidatePath(`/${lang}/admin`, "layout");
}

export async function assignAction(lang: string, jobId: string, formData: FormData) {
  const user = await requireUser(lang);
  const teamId = String(formData.get("teamId") ?? "");
  if (!teamId) return;
  try {
    await assignTeam(jobId, teamId, user.email);
  } catch (e) {
    fail(lang, "dispatch", e);
  }
  revalidatePath(`/${lang}/admin`, "layout");
}

export async function moveJobAction(lang: string, jobId: string, to: JobStatus) {
  const user = await requireUser(lang);
  try {
    await moveJob(jobId, to, user.email);
  } catch (e) {
    fail(lang, "dispatch", e);
  }
  revalidatePath(`/${lang}/admin`, "layout");
}

export async function cancelQuoteAction(lang: string, quoteId: string) {
  const user = await requireUser(lang);
  try {
    await cancelQuote(quoteId, user.email);
  } catch (e) {
    fail(lang, "requests", e);
  }
  revalidatePath(`/${lang}/admin`, "layout");
}

export async function cancelSeriesAction(lang: string, quoteId: string) {
  const user = await requireUser(lang);
  try {
    await cancelSeries(quoteId, user.email);
  } catch (e) {
    fail(lang, "requests", e);
  }
  revalidatePath(`/${lang}/admin`, "layout");
}

const eur = z.coerce.number().min(0).max(1000);
const priceSchema = z.object({
  kind: z.enum(["service", "property", "frequency", "addon"]),
  id: z.string(),
  base: eur.optional(), perRoom: eur.optional(), perM2: eur.optional(),
  multiplier: z.coerce.number().min(0.5).max(3).optional(),
  price: eur.optional(),
});

/** One handler for the four pricing tables. */
export async function savePricing(lang: string, formData: FormData) {
  const user = await requireUser(lang, ["OWNER"]);
  const opt = (k: string) => (String(formData.get(k) ?? "").trim() === "" ? undefined : formData.get(k));
  const p = priceSchema.safeParse({ kind: formData.get("kind"), id: formData.get("id"), base: opt("base"), perRoom: opt("perRoom"), perM2: opt("perM2"), multiplier: opt("multiplier"), price: opt("price") });
  if (!p.success) return;
  const c = (v: number | undefined) => Math.round((v ?? 0) * 100);
  const active = formData.get("active") === "on";
  if (p.data.kind === "service") await db.serviceType.update({ where: { id: p.data.id }, data: { baseCents: c(p.data.base), perRoomCents: c(p.data.perRoom), perM2Cents: c(p.data.perM2), active } });
  if (p.data.kind === "property") await db.propertyType.update({ where: { id: p.data.id }, data: { multiplierBp: Math.round((p.data.multiplier ?? 1) * 10000) } });
  if (p.data.kind === "frequency") await db.frequency.update({ where: { id: p.data.id }, data: { factorBp: Math.round((p.data.multiplier ?? 1) * 10000) } });
  if (p.data.kind === "addon") await db.addOn.update({ where: { id: p.data.id }, data: { priceCents: c(p.data.price), active } });
  await log(user.email, `pricing.${p.data.kind}.updated`, "Pricing", p.data.id);
  revalidatePath(`/${lang}`, "layout");
}

const areaSchema = z.object({ id: z.string(), postcodes: z.string().trim().min(2).max(200).regex(/^[0-9A-Za-z, ]+$/) });

export async function saveArea(lang: string, formData: FormData) {
  const user = await requireUser(lang, ["OWNER"]);
  const p = areaSchema.safeParse({ id: formData.get("id"), postcodes: formData.get("postcodes") });
  if (!p.success) return;
  await db.serviceArea.update({ where: { id: p.data.id }, data: { postcodes: p.data.postcodes.replace(/\s+/g, ""), active: formData.get("active") === "on" } });
  await log(user.email, "area.updated", "ServiceArea", p.data.id);
  revalidatePath(`/${lang}`, "layout");
}

const dayTime = (v: FormDataEntryValue | null) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v ?? ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export async function saveSettings(lang: string, formData: FormData) {
  const user = await requireUser(lang, ["OWNER"]);
  const start = dayTime(formData.get("dayStart"));
  const end = dayTime(formData.get("dayEnd"));
  const series = Number(formData.get("seriesVisits"));
  if (start == null || end == null || end <= start || !Number.isInteger(series) || series < 1 || series > 26) return;
  await db.setting.upsert({ where: { id: 1 }, update: { dayStartMin: start, dayEndMin: end, seriesVisits: series }, create: { id: 1, dayStartMin: start, dayEndMin: end, seriesVisits: series } });
  await log(user.email, "settings.updated", "Setting", "1");
  revalidatePath(`/${lang}`, "layout");
}
