import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { cancelQuoteAction, cancelSeriesAction, scheduleAction, sendQuoteAction } from "../actions";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { formatPrice, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const STATUSES = ["REQUESTED", "QUOTED", "SCHEDULED", "CANCELLED"] as const;

export default async function Requests({ params, searchParams }: PageProps<"/[lang]/admin/requests">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const status = one(sp.status);
  const err = one(sp.err);
  const errDate = one(sp.date);
  const d = await getDictionary(lang);
  const t = d.admin.requests;
  const [quotes, teams] = await Promise.all([
    db.quote.findMany({
      where: STATUSES.includes(status as never) ? { status: status as (typeof STATUSES)[number] } : {},
      include: { customer: true, serviceType: true, propertyType: true, frequency: true, jobs: { orderBy: { seq: "asc" } } },
      orderBy: [{ createdAt: "desc" }],
      take: 100,
    }),
    db.team.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  const errors = t.error as Record<string, string>;

  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      {err && <p className="err mt-3 text-base" role="alert">{(errors[err] ?? err).replace("{date}", errDate)}</p>}
      <form className="mt-4 flex flex-wrap gap-3" role="search">
        <select name="status" defaultValue={status} aria-label={t.status} className="field max-w-[240px]">
          <option value="">{t.all}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{d.request.status[s]}</option>)}
        </select>
        <button className="btn">OK</button>
      </form>

      {quotes.length === 0 ? <p className="mt-6 text-muted">{t.empty}</p> : (
        <ul className="mt-4 grid gap-3">
          {quotes.map((q) => (
            <li key={q.id} className="card">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-bold">#{q.quoteNo} · {q.customer.name}</p>
                <p className="font-semibold" data-testid="quote-status">{d.request.status[q.status]}</p>
              </div>
              <p className="text-sm text-muted">{q.customer.email} · {q.addressLine}, {q.postcode} {q.city}</p>
              <p className="mt-1 text-sm">{pick(q.serviceType, "name", lang)} · {pick(q.propertyType, "name", lang)} · {q.rooms} / {q.sizeM2} m² · {pick(q.frequency, "name", lang)}</p>
              <p className="text-sm">{t.estimate}: <strong>{formatPrice(q.priceCents, lang)}</strong> · {Math.round(q.durationMin / 6) / 10} h · {t.preferred}: <span className="font-mono">{q.preferredDate.toISOString().slice(0, 10)}</span> ({q.preferredWindow === "MORNING" ? d.quote.morning : d.quote.afternoon})</p>
              {q.accessNotes && <p className="text-sm italic">“{q.accessNotes}”</p>}

              {q.status === "REQUESTED" && (
                <form action={sendQuoteAction.bind(null, lang, q.id)} className="mt-3 flex flex-wrap items-end gap-3">
                  <div><label className="label" htmlFor={`pr-${q.id}`}>{t.price}</label><input id={`pr-${q.id}`} name="price" type="number" min={0} step="0.01" defaultValue={(q.priceCents / 100).toFixed(2)} className="field w-40" /></div>
                  <button className="btn">{t.send}</button>
                </form>
              )}
              {q.status === "QUOTED" && (
                <form action={scheduleAction.bind(null, lang, q.id)} className="mt-3 flex flex-wrap items-end gap-3">
                  <div><label className="label" htmlFor={`d-${q.id}`}>{t.firstDate}</label><input id={`d-${q.id}`} name="date" type="date" required defaultValue={q.preferredDate.toISOString().slice(0, 10)} className="field" /></div>
                  <div><label className="label" htmlFor={`t-${q.id}`}>{t.startTime}</label><input id={`t-${q.id}`} name="time" type="time" step={900} required defaultValue={q.preferredWindow === "MORNING" ? "09:00" : "13:00"} className="field" /></div>
                  <div>
                    <label className="label" htmlFor={`tm-${q.id}`}>{t.team}</label>
                    <select id={`tm-${q.id}`} name="teamId" className="field" defaultValue="">
                      <option value="">{t.noTeam}</option>
                      {teams.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
                    </select>
                  </div>
                  <button className="btn">{t.schedule}</button>
                </form>
              )}
              {q.jobs.length > 0 && (
                <p className="mt-3 text-sm"><strong>{t.visits}:</strong> {q.jobs.length} · {q.jobs.map((j) => `${j.date.toISOString().slice(5, 10)} ${hm(j.startMin)}`).slice(0, 4).join(", ")}{q.jobs.length > 4 ? " …" : ""}</p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {(q.status === "REQUESTED" || q.status === "QUOTED") && (
                  <form action={cancelQuoteAction.bind(null, lang, q.id)}><button className="btn btn-danger !min-h-[36px] !px-3">{t.cancel}</button></form>
                )}
                {q.status === "SCHEDULED" && (
                  <form action={cancelSeriesAction.bind(null, lang, q.id)}><button className="btn btn-danger !min-h-[36px] !px-3">{t.cancelSeries}</button></form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
