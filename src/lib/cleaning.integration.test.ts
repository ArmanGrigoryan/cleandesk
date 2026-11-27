import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { assignTeam, cancelQuote, cancelSeries, estimate, moveJob, requestQuote, scheduleQuote, sendQuote } from "@/lib/cleaning";

// Runs against the demo database (seeded). Scheduling uses dates ~100+ days ahead so it never collides with demo visits.
const emailDomain = "@cleandesk-test.example";
const id: Record<string, string> = {};
const plus = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const START = plus(100);
const input = (over: Record<string, unknown> = {}) => ({
  serviceTypeId: id.regular, propertyTypeId: id.apartment, frequencyId: id.once, rooms: 3, sizeM2: 80, addOnIds: [], addressLine: "1 Test Street", postcode: "9000", city: "Demo City",
  preferredDate: plus(5), preferredWindow: "MORNING" as const, customerName: "Test Client", customerEmail: `client${emailDomain}`, locale: "en" as const, ...over,
});
const cleanup = async () => {
  const customers = await db.customer.findMany({ where: { email: { endsWith: emailDomain } }, select: { id: true } });
  await db.quote.deleteMany({ where: { customerId: { in: customers.map((c) => c.id) } } });
  await db.customer.deleteMany({ where: { id: { in: customers.map((c) => c.id) } } });
};
/** Creates a quote and moves it to QUOTED, ready to schedule. */
const quoted = async (over: Record<string, unknown> = {}) => {
  const q = await requestQuote(input(over));
  await sendQuote(q.id, "test");
  return q;
};
const jobsOf = (quoteId: string) => db.job.findMany({ where: { quoteId }, orderBy: { seq: "asc" } });

beforeAll(async () => {
  const slug = async (m: "serviceType" | "propertyType" | "frequency", s: string) => (await (db[m] as unknown as { findUniqueOrThrow: (a: unknown) => Promise<{ id: string }> }).findUniqueOrThrow({ where: { slug: s } })).id;
  id.regular = await slug("serviceType", "regular");
  id.apartment = await slug("propertyType", "apartment");
  id.house = await slug("propertyType", "house");
  id.once = await slug("frequency", "once");
  id.weekly = await slug("frequency", "weekly");
  id.biweekly = await slug("frequency", "biweekly");
  id.monthly = await slug("frequency", "monthly");
  id.oven = (await db.addOn.findUniqueOrThrow({ where: { slug: "oven" } })).id;
  id.fridge = (await db.addOn.findUniqueOrThrow({ where: { slug: "fridge" } })).id;
  id.alpha = (await db.team.findFirstOrThrow({ where: { name: "Team Alpha" } })).id;
  id.bravo = (await db.team.findFirstOrThrow({ where: { name: "Team Bravo" } })).id;
  await cleanup();
});
afterAll(async () => {
  await cleanup();
  await db.$disconnect();
});

describe("server-side estimate", () => {
  it("one-off apartment: (3000 + 1200 x 3 + 40 x 80) = 9800 and 180 minutes", async () => {
    const e = await estimate({ serviceTypeId: id.regular, propertyTypeId: id.apartment, frequencyId: id.once, rooms: 3, sizeM2: 80, addOnIds: [] });
    expect(e.priceCents).toBe(9800);
    expect(e.durationMin).toBe(180);
  });
  it("weekly house with an oven and a fridge: 9800 x 1.2 x 0.85 + 2500 + 1500", async () => {
    const e = await estimate({ serviceTypeId: id.regular, propertyTypeId: id.house, frequencyId: id.weekly, rooms: 3, sizeM2: 80, addOnIds: [id.oven, id.fridge] });
    expect(e.priceCents).toBe(9996 + 4000);
    expect(e.durationMin).toBe(Math.ceil((60 + 60 + 48 + 50) / 15) * 15); // 218 -> 225
  });
  it("rejects unknown options and out-of-range sizes", async () => {
    await expect(estimate({ serviceTypeId: "x", propertyTypeId: id.apartment, frequencyId: id.once, rooms: 3, sizeM2: 80, addOnIds: [] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(estimate({ serviceTypeId: id.regular, propertyTypeId: id.apartment, frequencyId: id.once, rooms: 0, sizeM2: 80, addOnIds: [] })).rejects.toMatchObject({ code: "INVALID" });
    await expect(estimate({ serviceTypeId: id.regular, propertyTypeId: id.apartment, frequencyId: id.once, rooms: 3, sizeM2: 5, addOnIds: [] })).rejects.toMatchObject({ code: "INVALID" });
  });
});

describe("quote request validation", () => {
  it("stores the server estimate and ignores any client price", async () => {
    const q = await requestQuote(input({ priceCents: 1 }));
    expect(q.priceCents).toBe(9800);
    expect(q.status).toBe("REQUESTED");
  });
  it("rejects addresses outside the service areas", async () => {
    await expect(requestQuote(input({ postcode: "1000" }))).rejects.toMatchObject({ code: "NO_AREA" });
    expect((await requestQuote(input({ postcode: "9 030" }))).postcode).toBe("9030");
  });
  it("rejects door codes in the access notes", async () => {
    await expect(requestQuote(input({ accessNotes: "Alarm code 123456" }))).rejects.toMatchObject({ code: "BAD_NOTES" });
    await requestQuote(input({ accessNotes: "Key is under the blue pot" }));
  });
  it("rejects past dates and dates too far ahead", async () => {
    await expect(requestQuote(input({ preferredDate: plus(0) }))).rejects.toMatchObject({ code: "BAD_DATE" });
    await expect(requestQuote(input({ preferredDate: plus(200) }))).rejects.toMatchObject({ code: "BAD_DATE" });
  });
});

describe("quote conversion and recurrence", () => {
  it("one-off creates a single visit", async () => {
    const q = await quoted();
    const dates = await scheduleQuote(q.id, { date: START, startMin: 540 }, "test");
    expect(dates).toEqual([START]);
    expect((await jobsOf(q.id)).map((j) => j.status)).toEqual(["SCHEDULED"]);
    expect((await db.quote.findUniqueOrThrow({ where: { id: q.id } })).status).toBe("SCHEDULED");
  });
  it("weekly series has 8 visits exactly 7 days apart on the same weekday", async () => {
    const q = await quoted({ frequencyId: id.weekly });
    await scheduleQuote(q.id, { date: START, startMin: 600 }, "test");
    const jobs = await jobsOf(q.id);
    expect(jobs).toHaveLength(8);
    for (let i = 1; i < jobs.length; i++) expect(jobs[i].date.getTime() - jobs[i - 1].date.getTime()).toBe(7 * 86_400_000);
    expect(new Set(jobs.map((j) => j.date.getUTCDay())).size).toBe(1);
    expect(jobs.every((j) => j.durationMin === q.durationMin)).toBe(true);
  });
  it("every two weeks and every four weeks use 14 and 28 day intervals", async () => {
    const b = await quoted({ frequencyId: id.biweekly });
    await scheduleQuote(b.id, { date: START, startMin: 660 }, "test");
    const bj = await jobsOf(b.id);
    expect(bj[1].date.getTime() - bj[0].date.getTime()).toBe(14 * 86_400_000);
    const m = await quoted({ frequencyId: id.monthly });
    await scheduleQuote(m.id, { date: START, startMin: 720 }, "test");
    const mj = await jobsOf(m.id);
    expect(mj[1].date.getTime() - mj[0].date.getTime()).toBe(28 * 86_400_000);
  });
  it("only a quoted request can be scheduled", async () => {
    const q = await requestQuote(input());
    await expect(scheduleQuote(q.id, { date: START, startMin: 540 }, "test")).rejects.toMatchObject({ code: "BAD_STATE" });
  });
});

describe("team scheduling", () => {
  const TEAM_DAY = plus(250);
  it("assigns a team and rejects an overlapping visit for the same team (all or nothing)", async () => {
    const a = await quoted();
    await scheduleQuote(a.id, { date: TEAM_DAY, startMin: 540, teamId: id.alpha }, "test"); // 09:00 for 180 min
    expect((await jobsOf(a.id))[0].status).toBe("ASSIGNED");
    const b = await quoted();
    await expect(scheduleQuote(b.id, { date: TEAM_DAY, startMin: 600, teamId: id.alpha }, "test")).rejects.toMatchObject({ code: "TEAM_BUSY" });
    expect(await jobsOf(b.id)).toHaveLength(0); // nothing was created
    expect((await db.quote.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("QUOTED");
    await scheduleQuote(b.id, { date: TEAM_DAY, startMin: 600, teamId: id.bravo }, "test"); // another team is free
  });
  it("allows back-to-back visits and rejects visits outside the working day", async () => {
    const day = plus(251);
    const a = await quoted();
    await scheduleQuote(a.id, { date: day, startMin: 480, teamId: id.alpha }, "test"); // 08:00-11:00
    const b = await quoted();
    await scheduleQuote(b.id, { date: day, startMin: 660, teamId: id.alpha }, "test"); // 11:00-14:00 starts when the first ends
    const c = await quoted();
    await expect(scheduleQuote(c.id, { date: day, startMin: 1020, teamId: id.alpha }, "test")).rejects.toMatchObject({ code: "OUTSIDE_DAY" });
    await expect(scheduleQuote(c.id, { date: day, startMin: 545, teamId: id.alpha }, "test")).rejects.toMatchObject({ code: "BAD_TIME" });
  });
  it("a recurring series is rejected when any later visit collides", async () => {
    const blockerDay = new Date(new Date(`${plus(260)}T00:00:00.000Z`).getTime() + 14 * 86_400_000).toISOString().slice(0, 10); // 3rd visit of a weekly series
    const blocker = await quoted();
    await scheduleQuote(blocker.id, { date: blockerDay, startMin: 540, teamId: id.alpha }, "test");
    const weekly = await quoted({ frequencyId: id.weekly });
    await expect(scheduleQuote(weekly.id, { date: plus(260), startMin: 540, teamId: id.alpha }, "test")).rejects.toMatchObject({ code: "TEAM_BUSY", detail: blockerDay });
    expect(await jobsOf(weekly.id)).toHaveLength(0);
  });
  it("assigning a team to an unassigned visit runs the same overlap check", async () => {
    const day = plus(270);
    const a = await quoted();
    await scheduleQuote(a.id, { date: day, startMin: 540, teamId: id.alpha }, "test");
    const b = await quoted();
    await scheduleQuote(b.id, { date: day, startMin: 570 }, "test"); // unassigned, overlaps with Alpha's visit
    const job = (await jobsOf(b.id))[0];
    await expect(assignTeam(job.id, id.alpha, "test")).rejects.toMatchObject({ code: "TEAM_BUSY" });
    await assignTeam(job.id, id.bravo, "test");
  });
});

describe("job workflow", () => {
  it("scheduled -> assigned (needs a team) -> in progress -> completed; skipping is rejected", async () => {
    const q = await quoted();
    await scheduleQuote(q.id, { date: plus(280), startMin: 540 }, "test");
    const job = (await jobsOf(q.id))[0];
    await expect(moveJob(job.id, "ASSIGNED", "test")).rejects.toMatchObject({ code: "NO_TEAM" });
    await assignTeam(job.id, id.bravo, "test");
    await expect(moveJob(job.id, "IN_PROGRESS", "test")).rejects.toMatchObject({ code: "BAD_TRANSITION" }); // still SCHEDULED
    for (const s of ["ASSIGNED", "IN_PROGRESS", "COMPLETED"] as const) {
      await moveJob(job.id, s, "test");
      expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).status).toBe(s);
    }
  });
  it("cannot cancel a visit once it is in progress", async () => {
    const q = await quoted();
    await scheduleQuote(q.id, { date: plus(281), startMin: 540, teamId: id.bravo }, "test");
    const job = (await jobsOf(q.id))[0];
    await moveJob(job.id, "IN_PROGRESS", "test");
    await expect(moveJob(job.id, "CANCELLED", "test")).rejects.toMatchObject({ code: "BAD_TRANSITION" });
  });
});

describe("cancelling", () => {
  it("a quote can be cancelled before scheduling but not afterwards; the series can be cancelled by staff", async () => {
    const open = await requestQuote(input());
    await cancelQuote(open.id, "test");
    expect((await db.quote.findUniqueOrThrow({ where: { id: open.id } })).status).toBe("CANCELLED");
    const q = await quoted({ frequencyId: id.weekly });
    await scheduleQuote(q.id, { date: plus(290), startMin: 540 }, "test");
    await expect(cancelQuote(q.id, "test")).rejects.toMatchObject({ code: "BAD_STATE" });
    await cancelSeries(q.id, "test");
    expect((await jobsOf(q.id)).every((j) => j.status === "CANCELLED")).toBe(true);
    expect((await db.quote.findUniqueOrThrow({ where: { id: q.id } })).status).toBe("CANCELLED");
  });
  it("the cancelled series no longer blocks the team", async () => {
    const day = plus(291);
    const a = await quoted();
    await scheduleQuote(a.id, { date: day, startMin: 540, teamId: id.alpha }, "test");
    await cancelSeries(a.id, "test");
    const b = await quoted();
    await scheduleQuote(b.id, { date: day, startMin: 540, teamId: id.alpha }, "test");
  });
});

