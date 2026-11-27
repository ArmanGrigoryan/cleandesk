import "dotenv/config";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL }) });

const services = [
  { slug: "regular", sortOrder: 1, commercial: false, baseCents: 3000, perRoomCents: 1200, perM2Cents: 40, baseMinutes: 60, perRoomMinutes: 20, perM2Minutes: 6, nameEn: "Regular home clean", nameNl: "Regelmatige woningreiniging", nameFr: "Ménage régulier",
    descEn: "Dusting, vacuuming, mopping, kitchen and bathrooms.", descNl: "Afstoffen, stofzuigen, dweilen, keuken en badkamers.", descFr: "Dépoussiérage, aspirateur, lavage des sols, cuisine et salles de bain." },
  { slug: "deep", sortOrder: 2, commercial: false, baseCents: 5500, perRoomCents: 2000, perM2Cents: 70, baseMinutes: 120, perRoomMinutes: 35, perM2Minutes: 8, nameEn: "Deep clean", nameNl: "Grote schoonmaak", nameFr: "Grand nettoyage",
    descEn: "Thorough clean including inside cupboards, limescale and hard-to-reach areas.", descNl: "Grondige reiniging inclusief binnenkant kasten, kalkaanslag en moeilijk bereikbare plekken.", descFr: "Nettoyage en profondeur, y compris l'intérieur des placards, le calcaire et les zones difficiles d'accès." },
  { slug: "office", sortOrder: 3, commercial: true, baseCents: 4500, perRoomCents: 1000, perM2Cents: 35, baseMinutes: 60, perRoomMinutes: 10, perM2Minutes: 5, nameEn: "Office clean", nameNl: "Kantoorreiniging", nameFr: "Nettoyage de bureaux",
    descEn: "Workstations, meeting rooms, kitchenette and sanitary areas.", descNl: "Werkplekken, vergaderzalen, keukenhoek en sanitair.", descFr: "Postes de travail, salles de réunion, coin cuisine et sanitaires." },
  { slug: "move-out", sortOrder: 4, commercial: false, baseCents: 7000, perRoomCents: 2500, perM2Cents: 80, baseMinutes: 150, perRoomMinutes: 40, perM2Minutes: 10, nameEn: "Move-out clean", nameNl: "Verhuisreiniging", nameFr: "Nettoyage de fin de bail",
    descEn: "End-of-tenancy clean of an empty property.", descNl: "Eindschoonmaak van een lege woning.", descFr: "Nettoyage de fin de bail d'un logement vide." },
];
const properties = [
  { slug: "apartment", sortOrder: 1, multiplierBp: 10000, nameEn: "Apartment", nameNl: "Appartement", nameFr: "Appartement" },
  { slug: "house", sortOrder: 2, multiplierBp: 12000, nameEn: "House", nameNl: "Huis", nameFr: "Maison" },
  { slug: "office", sortOrder: 3, multiplierBp: 11000, nameEn: "Office", nameNl: "Kantoor", nameFr: "Bureau" },
];
const frequencies = [
  { slug: "once", sortOrder: 1, factorBp: 10000, intervalDays: null, nameEn: "One time", nameNl: "Eenmalig", nameFr: "Une fois" },
  { slug: "weekly", sortOrder: 2, factorBp: 8500, intervalDays: 7, nameEn: "Every week (15% off)", nameNl: "Elke week (15% korting)", nameFr: "Chaque semaine (15 % de réduction)" },
  { slug: "biweekly", sortOrder: 3, factorBp: 9000, intervalDays: 14, nameEn: "Every 2 weeks (10% off)", nameNl: "Om de 2 weken (10% korting)", nameFr: "Toutes les 2 semaines (10 % de réduction)" },
  { slug: "monthly", sortOrder: 4, factorBp: 9500, intervalDays: 28, nameEn: "Every 4 weeks (5% off)", nameNl: "Om de 4 weken (5% korting)", nameFr: "Toutes les 4 semaines (5 % de réduction)" },
];
const addOns = [
  { slug: "oven", priceCents: 2500, minutes: 30, nameEn: "Oven cleaning", nameNl: "Oven reinigen", nameFr: "Nettoyage du four" },
  { slug: "fridge", priceCents: 1500, minutes: 20, nameEn: "Fridge cleaning", nameNl: "Koelkast reinigen", nameFr: "Nettoyage du réfrigérateur" },
  { slug: "windows", priceCents: 3000, minutes: 45, nameEn: "Interior windows", nameNl: "Ramen binnenkant", nameFr: "Vitres intérieures" },
  { slug: "balcony", priceCents: 1500, minutes: 20, nameEn: "Balcony or terrace", nameNl: "Balkon of terras", nameFr: "Balcon ou terrasse" },
];

const iso = (d: Date) => d.toISOString().slice(0, 10);

async function main() {
  await db.activityLog.deleteMany();
  await db.job.deleteMany();
  await db.quoteAddOn.deleteMany();
  await db.quote.deleteMany();
  await db.customer.deleteMany();
  await db.team.deleteMany();
  await db.serviceArea.deleteMany();
  await db.addOn.deleteMany();
  await db.frequency.deleteMany();
  await db.propertyType.deleteMany();
  await db.serviceType.deleteMany();
  await db.setting.deleteMany();
  await db.user.deleteMany();

  const hash = await bcrypt.hash("demo1234", 10);
  await db.user.create({ data: { email: "owner@cleandesk.demo", name: "Demo Owner", passwordHash: hash, role: "OWNER" } });
  await db.user.create({ data: { email: "dispatch@cleandesk.demo", name: "Demo Dispatcher", passwordHash: hash, role: "STAFF" } });
  await db.setting.create({ data: { id: 1, dayStartMin: 480, dayEndMin: 1080, seriesVisits: 8 } });
  await db.serviceArea.create({ data: { name: "City centre", postcodes: "9000,9030,9040" } });
  await db.serviceArea.create({ data: { name: "Suburbs", postcodes: "9050,9100,9200" } });
  const alpha = await db.team.create({ data: { name: "Team Alpha" } });
  const bravo = await db.team.create({ data: { name: "Team Bravo" } });

  const sv: Awaited<ReturnType<typeof db.serviceType.create>>[] = [];
  const pr: Awaited<ReturnType<typeof db.propertyType.create>>[] = [];
  const fr: Awaited<ReturnType<typeof db.frequency.create>>[] = [];
  const ad: Awaited<ReturnType<typeof db.addOn.create>>[] = [];
  for (const s of services) sv.push(await db.serviceType.create({ data: s }));
  for (const p of properties) pr.push(await db.propertyType.create({ data: p }));
  for (const f of frequencies) fr.push(await db.frequency.create({ data: f }));
  for (const a of addOns) ad.push(await db.addOn.create({ data: a }));

  const names = ["Julie Wouters", "Hakim Ziani", "Petra Smets", "Dirk Lambrecht", "Sofie Maes"];
  const customers: Awaited<ReturnType<typeof db.customer.create>>[] = [];
  for (const [i, n] of names.entries()) customers.push(await db.customer.create({ data: { name: n, email: `demo.client${i + 1}@example.com` } }));

  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const day = (n: number) => new Date(today.getTime() + n * 86_400_000);
  let n = 0;
  const makeQuote = async (opts: { service: number; property: number; freq: number; rooms: number; m2: number; add: number[]; status: "REQUESTED" | "QUOTED" | "SCHEDULED"; prefDays: number; postcode?: string }) => {
    const s = sv[opts.service], p = pr[opts.property], f = fr[opts.freq], adds = opts.add.map((i) => ad[i]);
    const raw = s.baseCents + s.perRoomCents * opts.rooms + s.perM2Cents * opts.m2;
    const price = Math.round((raw * p.multiplierBp * f.factorBp) / 100_000_000) + adds.reduce((x, a) => x + a.priceCents, 0);
    const mins = Math.ceil((s.baseMinutes + s.perRoomMinutes * opts.rooms + Math.ceil((s.perM2Minutes * opts.m2) / 10) + adds.reduce((x, a) => x + a.minutes, 0)) / 15) * 15;
    const q = await db.quote.create({ data: {
      token: randomBytes(18).toString("base64url"), status: opts.status, customerId: customers[n % customers.length].id, serviceTypeId: s.id, propertyTypeId: p.id, frequencyId: f.id,
      rooms: opts.rooms, sizeM2: opts.m2, addressLine: `${10 + n} Demo Street`, postcode: opts.postcode ?? "9000", city: "Demo City", accessNotes: n % 2 === 0 ? "Key is with the neighbour" : null,
      preferredDate: day(opts.prefDays), preferredWindow: n % 2 === 0 ? "MORNING" : "AFTERNOON", priceCents: price, durationMin: mins,
      addOns: { create: adds.map((a) => ({ addOnId: a.id, priceCents: a.priceCents })) },
    } });
    n++;
    return { q, mins };
  };

  // Scheduled series: weekly home clean for Team Alpha (a few past completed visits, then upcoming ones).
  const weekly = await makeQuote({ service: 0, property: 1, freq: 1, rooms: 4, m2: 110, add: [0], status: "SCHEDULED", prefDays: -14 });
  for (let i = 0; i < 8; i++) {
    const offset = -14 + i * 7;
    await db.job.create({ data: { quoteId: weekly.q.id, seq: i + 1, date: day(offset), startMin: 540, durationMin: weekly.mins, teamId: alpha.id, status: offset < 0 ? "COMPLETED" : offset === 0 ? "IN_PROGRESS" : "ASSIGNED" } });
  }
  // One-off deep clean scheduled but not yet assigned.
  const deep = await makeQuote({ service: 1, property: 0, freq: 0, rooms: 3, m2: 85, add: [1, 2], status: "SCHEDULED", prefDays: 3 });
  await db.job.create({ data: { quoteId: deep.q.id, seq: 1, date: day(3), startMin: 600, durationMin: deep.mins, status: "SCHEDULED" } });
  // Office clean for Team Bravo, two visits.
  const office = await makeQuote({ service: 2, property: 2, freq: 2, rooms: 6, m2: 220, add: [], status: "SCHEDULED", prefDays: 1 });
  for (let i = 0; i < 4; i++) await db.job.create({ data: { quoteId: office.q.id, seq: i + 1, date: day(1 + i * 14), startMin: 1020 - office.mins, durationMin: office.mins, teamId: bravo.id, status: "ASSIGNED" } });
  // Open requests waiting for the dispatcher.
  await makeQuote({ service: 0, property: 0, freq: 2, rooms: 2, m2: 60, add: [3], status: "REQUESTED", prefDays: 6 });
  await makeQuote({ service: 3, property: 1, freq: 0, rooms: 5, m2: 140, add: [0, 1], status: "REQUESTED", prefDays: 10, postcode: "9100" });
  await makeQuote({ service: 0, property: 1, freq: 3, rooms: 3, m2: 95, add: [], status: "QUOTED", prefDays: 5 });
  console.log(`Seeded: ${sv.length} service types, ${fr.length} frequencies, ${ad.length} add-ons, 2 areas, 2 teams, ${n} demo quotes. Logins: owner@cleandesk.demo / dispatch@cleandesk.demo, password demo1234 (today ${iso(today)})`);
}

main().finally(() => db.$disconnect());
