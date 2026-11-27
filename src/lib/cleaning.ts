import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { canMoveJob, checkVisitSlot, estimateCents, estimateMinutes, findArea, recurrenceDates, validAccessNotes, type JobStatus } from "@/lib/rules";

export class CleanError extends Error {
  constructor(
    public code: "INVALID" | "NOT_FOUND" | "NO_AREA" | "BAD_NOTES" | "BAD_DATE" | "BAD_STATE" | "BAD_TIME" | "OUTSIDE_DAY" | "TEAM_BUSY" | "NO_TEAM" | "BAD_TRANSITION",
    public detail?: string,
  ) {
    super(code);
  }
}

const todayStr = () => new Date().toISOString().slice(0, 10);
const dayDate = (d: string) => new Date(`${d}T00:00:00.000Z`);
const addDays = (d: string, n: number) => new Date(dayDate(d).getTime() + n * 86_400_000).toISOString().slice(0, 10);

export async function getSettings() {
  return (await db.setting.findUnique({ where: { id: 1 } })) ?? { id: 1, dayStartMin: 480, dayEndMin: 1080, seriesVisits: 8 };
}

/** Server-side estimate. Used by the live preview and again when the request is saved. */
export async function estimate(input: { serviceTypeId: string; propertyTypeId: string; frequencyId: string; rooms: number; sizeM2: number; addOnIds: string[] }) {
  const unique = [...new Set(input.addOnIds)];
  const [service, property, frequency, addOns] = await Promise.all([
    db.serviceType.findUnique({ where: { id: input.serviceTypeId } }),
    db.propertyType.findUnique({ where: { id: input.propertyTypeId } }),
    db.frequency.findUnique({ where: { id: input.frequencyId } }),
    db.addOn.findMany({ where: { id: { in: unique }, active: true } }),
  ]);
  if (!service?.active || !property || !frequency || addOns.length !== unique.length) throw new CleanError("NOT_FOUND");
  if (!Number.isInteger(input.rooms) || input.rooms < 1 || input.rooms > 12 || !Number.isInteger(input.sizeM2) || input.sizeM2 < 15 || input.sizeM2 > 1000) throw new CleanError("INVALID");
  return {
    service, property, frequency, addOns,
    priceCents: estimateCents({ pricing: service, rooms: input.rooms, sizeM2: input.sizeM2, propertyBp: property.multiplierBp, frequencyBp: frequency.factorBp, addOnPricesCents: addOns.map((a) => a.priceCents) }),
    durationMin: estimateMinutes({ timing: { baseMinutes: service.baseMinutes, perRoomMinutes: service.perRoomMinutes, perM2Minutes: service.perM2Minutes }, rooms: input.rooms, sizeM2: input.sizeM2, addOnMinutes: addOns.map((a) => a.minutes) }),
  };
}

/** Is the postcode inside a service area? */
export async function inServiceArea(postcode: string) {
  return !!findArea(await db.serviceArea.findMany(), postcode);
}

export const requestInput = z.object({
  serviceTypeId: z.string().min(1),
  propertyTypeId: z.string().min(1),
  frequencyId: z.string().min(1),
  rooms: z.number().int().min(1).max(12),
  sizeM2: z.number().int().min(15).max(1000),
  addOnIds: z.array(z.string()).max(10).default([]),
  addressLine: z.string().trim().min(3).max(120),
  postcode: z.string().trim().min(3).max(10),
  city: z.string().trim().min(2).max(60),
  accessNotes: z.string().trim().max(300).optional(),
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  preferredWindow: z.enum(["MORNING", "AFTERNOON"]),
  customerName: z.string().trim().min(2).max(80),
  customerEmail: z.string().trim().email().max(120),
  customerPhone: z.string().trim().max(30).optional(),
  locale: z.enum(["en", "nl", "fr"]).default("en"),
});

export async function requestQuote(raw: unknown, today = todayStr()) {
  const parsed = requestInput.safeParse(raw);
  if (!parsed.success) throw new CleanError("INVALID");
  const i = parsed.data;
  if (i.accessNotes && !validAccessNotes(i.accessNotes)) throw new CleanError("BAD_NOTES");
  if (!(await inServiceArea(i.postcode))) throw new CleanError("NO_AREA");
  if (i.preferredDate <= today || i.preferredDate > addDays(today, 120)) throw new CleanError("BAD_DATE");
  const q = await estimate(i);
  const token = randomBytes(18).toString("base64url");

  return db.$transaction(async (tx) => {
    const customer = await tx.customer.upsert({
      where: { email: i.customerEmail.toLowerCase() },
      update: { name: i.customerName, phone: i.customerPhone },
      create: { name: i.customerName, email: i.customerEmail.toLowerCase(), phone: i.customerPhone },
    });
    const quote = await tx.quote.create({
      data: {
        token, customerId: customer.id, serviceTypeId: q.service.id, propertyTypeId: q.property.id, frequencyId: q.frequency.id, rooms: i.rooms, sizeM2: i.sizeM2,
        addressLine: i.addressLine, postcode: i.postcode.replace(/\s+/g, ""), city: i.city, accessNotes: i.accessNotes || null, preferredDate: dayDate(i.preferredDate), preferredWindow: i.preferredWindow,
        priceCents: q.priceCents, durationMin: q.durationMin, locale: i.locale,
        addOns: { create: q.addOns.map((a) => ({ addOnId: a.id, priceCents: a.priceCents })) },
      },
    });
    await tx.activityLog.create({ data: { actor: "customer", action: "quote.requested", entity: "Quote", entityId: quote.id, detail: `#${quote.quoteNo} ${q.service.slug} ${i.postcode}` } });
    return quote;
  });
}

/** Staff review: REQUESTED -> QUOTED, optionally adjusting the price after reviewing the request. */
export async function sendQuote(quoteId: string, actor: string, priceCents?: number) {
  const q = await db.quote.findUnique({ where: { id: quoteId } });
  if (!q) throw new CleanError("NOT_FOUND");
  if (q.status !== "REQUESTED") throw new CleanError("BAD_STATE");
  if (priceCents != null && (!Number.isInteger(priceCents) || priceCents < 0 || priceCents > 500_000)) throw new CleanError("INVALID");
  await db.$transaction([
    db.quote.update({ where: { id: quoteId }, data: { status: "QUOTED", ...(priceCents != null ? { priceCents } : {}) } }),
    db.activityLog.create({ data: { actor, action: "quote.sent", entity: "Quote", entityId: quoteId, detail: `#${q.quoteNo}${priceCents != null ? ` price ${q.priceCents} -> ${priceCents}` : ""}` } }),
  ]);
}

/**
 * Converts a quote into scheduled visits: one for a one-off clean, or a series on the frequency's interval.
 * With a team, every visit is checked for overlaps with that team's other visits (all-or-nothing).
 */
export async function scheduleQuote(quoteId: string, input: { date: string; startMin: number; teamId?: string }, actor: string) {
  const q = await db.quote.findUnique({ where: { id: quoteId }, include: { frequency: true } });
  if (!q) throw new CleanError("NOT_FOUND");
  if (q.status !== "QUOTED") throw new CleanError("BAD_STATE");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.date < todayStr()) throw new CleanError("BAD_DATE");
  const settings = await getSettings();
  const dates = recurrenceDates(input.date, q.frequency.intervalDays, settings.seriesVisits);

  return db.$transaction(async (tx) => {
    if (input.teamId) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"cleandesk:team:" + input.teamId}))`;
      const team = await tx.team.findUnique({ where: { id: input.teamId } });
      if (!team?.active) throw new CleanError("NOT_FOUND");
    }
    for (const date of dates) {
      const same = input.teamId ? await tx.job.findMany({ where: { teamId: input.teamId, date: dayDate(date), status: { not: "CANCELLED" } }, select: { startMin: true, durationMin: true } }) : [];
      const check = checkVisitSlot({ startMin: input.startMin, durationMin: q.durationMin }, settings, same);
      if (check !== "OK") throw new CleanError(check === "BAD_TIME" ? "BAD_TIME" : check === "OUTSIDE_DAY" ? "OUTSIDE_DAY" : "TEAM_BUSY", date);
    }
    await tx.job.createMany({
      data: dates.map((date, idx) => ({ quoteId, seq: idx + 1, date: dayDate(date), startMin: input.startMin, durationMin: q.durationMin, teamId: input.teamId ?? null, status: (input.teamId ? "ASSIGNED" : "SCHEDULED") as JobStatus })),
    });
    await tx.quote.update({ where: { id: quoteId }, data: { status: "SCHEDULED" } });
    await tx.activityLog.create({ data: { actor, action: "quote.scheduled", entity: "Quote", entityId: quoteId, detail: `#${q.quoteNo} ${dates.length} visit(s) from ${dates[0]}` } });
    return dates;
  });
}

/** Assigns (or changes) the team of a visit, with the same overlap check. */
export async function assignTeam(jobId: string, teamId: string, actor: string) {
  const job = await db.job.findUnique({ where: { id: jobId } });
  if (!job) throw new CleanError("NOT_FOUND");
  if (job.status !== "SCHEDULED" && job.status !== "ASSIGNED") throw new CleanError("BAD_STATE");
  const settings = await getSettings();
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"cleandesk:team:" + teamId}))`;
    const team = await tx.team.findUnique({ where: { id: teamId } });
    if (!team?.active) throw new CleanError("NOT_FOUND");
    const same = await tx.job.findMany({ where: { teamId, date: job.date, status: { not: "CANCELLED" }, id: { not: jobId } }, select: { startMin: true, durationMin: true } });
    const check = checkVisitSlot({ startMin: job.startMin, durationMin: job.durationMin }, settings, same);
    if (check !== "OK") throw new CleanError(check === "TEAM_BUSY" ? "TEAM_BUSY" : check === "OUTSIDE_DAY" ? "OUTSIDE_DAY" : "BAD_TIME");
    await tx.job.update({ where: { id: jobId }, data: { teamId } });
    await tx.activityLog.create({ data: { actor, action: "job.team_set", entity: "Job", entityId: jobId, detail: `team ${team.name}` } });
  });
}

export async function moveJob(jobId: string, to: JobStatus, actor: string) {
  const job = await db.job.findUnique({ where: { id: jobId } });
  if (!job) throw new CleanError("NOT_FOUND");
  if (!canMoveJob(job.status as JobStatus, to, job.teamId != null)) throw new CleanError(job.teamId == null && to === "ASSIGNED" ? "NO_TEAM" : "BAD_TRANSITION");
  await db.$transaction([
    db.job.update({ where: { id: jobId }, data: { status: to } }),
    db.activityLog.create({ data: { actor, action: `job.${to.toLowerCase()}`, entity: "Job", entityId: jobId, detail: `${job.status} -> ${to}` } }),
  ]);
}

/** Cancels a quote that has not been scheduled yet (customer or staff). */
export async function cancelQuote(quoteId: string, actor: string) {
  const q = await db.quote.findUnique({ where: { id: quoteId } });
  if (!q) throw new CleanError("NOT_FOUND");
  if (q.status === "CANCELLED") return;
  if (q.status === "SCHEDULED") throw new CleanError("BAD_STATE");
  await db.$transaction([
    db.quote.update({ where: { id: quoteId }, data: { status: "CANCELLED" } }),
    db.activityLog.create({ data: { actor, action: "quote.cancelled", entity: "Quote", entityId: quoteId, detail: `#${q.quoteNo}` } }),
  ]);
}

export async function cancelQuoteByToken(token: string) {
  const q = await db.quote.findUnique({ where: { token } });
  if (!q) throw new CleanError("NOT_FOUND");
  await cancelQuote(q.id, "customer");
}

/** Cancels every visit that has not started and the quote itself (staff). */
export async function cancelSeries(quoteId: string, actor: string) {
  const q = await db.quote.findUnique({ where: { id: quoteId }, include: { jobs: true } });
  if (!q) throw new CleanError("NOT_FOUND");
  await db.$transaction([
    db.job.updateMany({ where: { quoteId, status: { in: ["SCHEDULED", "ASSIGNED"] } }, data: { status: "CANCELLED" } }),
    db.quote.update({ where: { id: quoteId }, data: { status: "CANCELLED" } }),
    db.activityLog.create({ data: { actor, action: "quote.series_cancelled", entity: "Quote", entityId: quoteId, detail: `#${q.quoteNo}` } }),
  ]);
}
