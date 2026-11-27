import { describe, expect, it } from "vitest";
import { canMoveJob, checkVisitSlot, estimateCents, estimateMinutes, findArea, nextJobStatus, recurrenceDates, validAccessNotes } from "./rules";

const regular = { baseCents: 3000, perRoomCents: 1200, perM2Cents: 40 }; // per visit
const timing = { baseMinutes: 60, perRoomMinutes: 20, perM2Minutes: 6 }; // perM2Minutes is per 10 m2

describe("estimate", () => {
  it("one-off apartment: (3000 + 1200 x 3 + 40 x 80) x 1.00 x 1.00 = 9800", () => {
    expect(estimateCents({ pricing: regular, rooms: 3, sizeM2: 80, propertyBp: 10000, frequencyBp: 10000, addOnPricesCents: [] })).toBe(9800);
  });
  it("applies the property multiplier and the recurring discount", () => {
    // house x1.2, weekly x0.85: 9800 x 1.2 x 0.85 = 9996
    expect(estimateCents({ pricing: regular, rooms: 3, sizeM2: 80, propertyBp: 12000, frequencyBp: 8500, addOnPricesCents: [] })).toBe(9996);
  });
  it("adds flat add-ons after the multipliers", () => {
    expect(estimateCents({ pricing: regular, rooms: 3, sizeM2: 80, propertyBp: 10000, frequencyBp: 10000, addOnPricesCents: [2500, 1500] })).toBe(13800);
  });
  it("estimates minutes and rounds up to 15", () => {
    // 60 + 20x3 + ceil(6x80/10 = 48) = 168 -> 180
    expect(estimateMinutes({ timing, rooms: 3, sizeM2: 80, addOnMinutes: [] })).toBe(180);
    expect(estimateMinutes({ timing, rooms: 3, sizeM2: 80, addOnMinutes: [30] })).toBe(210); // 198 -> 210
  });
});

describe("recurrence dates", () => {
  it("is a single visit for one-off", () => expect(recurrenceDates("2030-01-08", null, 8)).toEqual(["2030-01-08"]));
  it("weekly: every 7 days", () => expect(recurrenceDates("2030-01-08", 7, 4)).toEqual(["2030-01-08", "2030-01-15", "2030-01-22", "2030-01-29"]));
  it("every two weeks and every 28 days keep the weekday and cross month ends", () => {
    expect(recurrenceDates("2030-01-25", 14, 3)).toEqual(["2030-01-25", "2030-02-08", "2030-02-22"]);
    expect(recurrenceDates("2030-01-31", 28, 3)).toEqual(["2030-01-31", "2030-02-28", "2030-03-28"]);
  });
  it("crosses a year end and a leap day", () => {
    expect(recurrenceDates("2031-12-30", 7, 2)).toEqual(["2031-12-30", "2032-01-06"]);
    expect(recurrenceDates("2032-02-22", 7, 2)).toEqual(["2032-02-22", "2032-02-29"]);
  });
});

describe("service area and access notes", () => {
  const areas = [{ postcodes: "9000,9030", active: true }, { postcodes: "9100", active: false }];
  it("matches by prefix and ignores inactive areas", () => {
    expect(findArea(areas, "9 000")).toBe(areas[0]);
    expect(findArea(areas, "9100")).toBeNull();
    expect(findArea(areas, "1000")).toBeNull();
  });
  it("rejects door codes and long notes", () => {
    expect(validAccessNotes("Key is under the blue plant pot")).toBe(true);
    expect(validAccessNotes("Door code 4521")).toBe(false);
    expect(validAccessNotes("Alarm 12-34")).toBe(false);
    expect(validAccessNotes("x".repeat(301))).toBe(false);
  });
});

describe("visit slot", () => {
  const day = { dayStartMin: 480, dayEndMin: 1080 };
  it("accepts a free slot inside the day", () => expect(checkVisitSlot({ startMin: 540, durationMin: 120 }, day, [])).toBe("OK"));
  it("rejects off-grid starts and visits outside the working day", () => {
    expect(checkVisitSlot({ startMin: 545, durationMin: 60 }, day, [])).toBe("BAD_TIME");
    expect(checkVisitSlot({ startMin: 420, durationMin: 60 }, day, [])).toBe("OUTSIDE_DAY");
    expect(checkVisitSlot({ startMin: 1020, durationMin: 120 }, day, [])).toBe("OUTSIDE_DAY");
  });
  it("rejects overlap with another visit of the same team but allows back-to-back", () => {
    const existing = [{ startMin: 540, durationMin: 120 }]; // 09:00-11:00
    expect(checkVisitSlot({ startMin: 600, durationMin: 60 }, day, existing)).toBe("TEAM_BUSY");
    expect(checkVisitSlot({ startMin: 480, durationMin: 90 }, day, existing)).toBe("TEAM_BUSY"); // 08:00-09:30
    expect(checkVisitSlot({ startMin: 660, durationMin: 60 }, day, existing)).toBe("OK"); // starts at 11:00
    expect(checkVisitSlot({ startMin: 480, durationMin: 60 }, day, existing)).toBe("OK"); // ends at 09:00
  });
});

describe("job workflow", () => {
  it("scheduled -> assigned -> in progress -> completed", () => {
    expect(nextJobStatus("SCHEDULED")).toBe("ASSIGNED");
    expect(nextJobStatus("ASSIGNED")).toBe("IN_PROGRESS");
    expect(nextJobStatus("IN_PROGRESS")).toBe("COMPLETED");
    expect(nextJobStatus("COMPLETED")).toBeNull();
  });
  it("assigning needs a team and steps cannot be skipped", () => {
    expect(canMoveJob("SCHEDULED", "ASSIGNED", false)).toBe(false);
    expect(canMoveJob("SCHEDULED", "ASSIGNED", true)).toBe(true);
    expect(canMoveJob("SCHEDULED", "IN_PROGRESS", true)).toBe(false);
    expect(canMoveJob("COMPLETED", "SCHEDULED", true)).toBe(false);
  });
  it("cancelling is only possible before the work starts", () => {
    expect(canMoveJob("SCHEDULED", "CANCELLED", false)).toBe(true);
    expect(canMoveJob("ASSIGNED", "CANCELLED", true)).toBe(true);
    expect(canMoveJob("IN_PROGRESS", "CANCELLED", true)).toBe(false);
  });
});
