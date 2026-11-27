import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { formatPrice, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export default async function Dashboard({ params, searchParams }: PageProps<"/[lang]/admin">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  await requireUser(lang);
  const d = await getDictionary(lang);
  const t = d.admin.dashboard;

  const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");
  const horizon = new Date(today.getTime() + 14 * 86_400_000);
  const active = { not: "CANCELLED" } as const;
  const [upcoming, open, todays] = await Promise.all([
    db.job.findMany({ where: { date: { gte: today, lt: horizon }, status: active }, include: { quote: true } }),
    db.quote.count({ where: { status: { in: ["REQUESTED", "QUOTED"] } } }),
    db.job.findMany({ where: { date: today, status: active }, include: { quote: { include: { serviceType: true, customer: true } }, team: true }, orderBy: { startMin: "asc" } }),
  ]);
  const revenue = upcoming.reduce((s, j) => s + j.quote.priceCents, 0);

  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      {sp.forbidden && <p className="err mt-2" role="alert">{d.admin.forbidden}</p>}
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="card"><p className="text-sm text-muted">{t.upcoming}</p><p className="text-3xl font-bold" data-testid="upcoming-count">{upcoming.length}</p></div>
        <div className="card"><p className="text-sm text-muted">{t.open}</p><p className="text-3xl font-bold" data-testid="open-count">{open}</p></div>
        <div className="card"><p className="text-sm text-muted">{t.revenue}</p><p className="text-3xl font-bold">{formatPrice(revenue, lang)}</p></div>
      </div>

      <h2 className="mt-8 text-xl font-bold">{t.today}</h2>
      {todays.length === 0 ? <p className="mt-2 text-muted">{t.none}</p> : (
        <ul className="mt-2 grid gap-2">
          {todays.map((j) => (
            <li key={j.id} className="card flex flex-wrap justify-between gap-2 py-3">
              <span className="font-mono">{hm(j.startMin)}–{hm(j.startMin + j.durationMin)}</span>
              <span>{j.quote.customer.name}</span>
              <span>{pick(j.quote.serviceType, "name", lang)}</span>
              <span className="text-muted">{j.team?.name ?? d.request.unassigned}</span>
              <span className="font-semibold">{d.request.jobStatus[j.status]}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
