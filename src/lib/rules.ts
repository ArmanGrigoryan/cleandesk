// Pure cleaning-business rules (no database access) so they are easy to test. Money is integer cents.

export type JobStatus = "SCHEDULED" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

export type Pricing = { baseCents: number; perRoomCents: number; perM2Cents: number };
export type Timing = { baseMinutes: number; perRoomMinutes: number; perM2Minutes: number }; // perM2Minutes is per 10 m2

/** Price per visit = (base + perRoom x rooms + perM2 x size) x property multiplier x frequency factor + add-ons. */
export function estimateCents(input: { pricing: Pricing; rooms: number; sizeM2: number; propertyBp: number; frequencyBp: number; addOnPricesCents: number[] }): number {
  const raw = input.pricing.baseCents + input.pricing.perRoomCents * input.rooms + input.pricing.perM2Cents * input.sizeM2;
  const adjusted = Math.round((raw * input.propertyBp * input.frequencyBp) / 100_000_000);
  return adjusted + input.addOnPricesCents.reduce((a, b) => a + b, 0);
}

/** Estimated visit length in minutes, rounded up to the next 15 minutes. */
export function estimateMinutes(input: { timing: Timing; rooms: number; sizeM2: number; addOnMinutes: number[] }): number {
  const raw = input.timing.baseMinutes + input.timing.perRoomMinutes * input.rooms + Math.ceil((input.timing.perM2Minutes * input.sizeM2) / 10) + input.addOnMinutes.reduce((a, b) => a + b, 0);
  return Math.ceil(raw / 15) * 15;
}

const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00.000Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);

/** Visit dates of a series. `intervalDays` null = a single one-off visit. Monthly is every 28 days so the weekday never drifts. */
export function recurrenceDates(startDate: string, intervalDays: number | null, count: number): string[] {
  if (intervalDays == null) return [startDate];
  return Array.from({ length: Math.max(1, count) }, (_, i) => addDays(startDate, i * intervalDays));
}

/** Finds the service area whose postcode prefix matches (spaces ignored). */
export function findArea<T extends { postcodes: string; active: boolean }>(areas: T[], postcode: string): T | null {
  const pc = postcode.replace(/\s+/g, "");
  return areas.find((a) => a.active && a.postcodes.split(",").map((p) => p.trim()).filter(Boolean).some((p) => pc.startsWith(p))) ?? null;
}

/** Access notes: short, and no door/alarm codes (any run of 4+ digits is rejected). */
export function validAccessNotes(s: string): boolean {
  return s.length <= 300 && !/\d{4,}/.test(s.replace(/[\s.-]/g, ""));
}

export const WINDOWS = { MORNING: [480, 720], AFTERNOON: [720, 1020] } as const; // preferred time windows (minutes)

export type SlotCheck = "OK" | "BAD_TIME" | "OUTSIDE_DAY" | "TEAM_BUSY";

/** A visit start must be on the 15-minute grid, inside the working day, and must not overlap another visit of the same team that day. */
export function checkVisitSlot(
  candidate: { startMin: number; durationMin: number },
  day: { dayStartMin: number; dayEndMin: number },
  teamVisits: { startMin: number; durationMin: number }[],
): SlotCheck {
  if (!Number.isInteger(candidate.startMin) || candidate.startMin % 15 !== 0 || candidate.durationMin <= 0) return "BAD_TIME";
  if (candidate.startMin < day.dayStartMin || candidate.startMin + candidate.durationMin > day.dayEndMin) return "OUTSIDE_DAY";
  const end = candidate.startMin + candidate.durationMin;
  if (teamVisits.some((v) => candidate.startMin < v.startMin + v.durationMin && v.startMin < end)) return "TEAM_BUSY";
  return "OK";
}

export function nextJobStatus(s: JobStatus): JobStatus | null {
  switch (s) {
    case "SCHEDULED": return "ASSIGNED";
    case "ASSIGNED": return "IN_PROGRESS";
    case "IN_PROGRESS": return "COMPLETED";
    default: return null;
  }
}

/** ASSIGNED needs a team. Cancelling is only possible before the work starts. */
export function canMoveJob(from: JobStatus, to: JobStatus, hasTeam: boolean): boolean {
  if (to === "CANCELLED") return from === "SCHEDULED" || from === "ASSIGNED";
  if (nextJobStatus(from) !== to) return false;
  return to === "ASSIGNED" || to === "IN_PROGRESS" || to === "COMPLETED" ? hasTeam : true;
}
