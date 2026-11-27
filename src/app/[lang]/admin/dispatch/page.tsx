import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { assignAction, moveJobAction } from "../actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { db } from "@/lib/db";
import { nextJobStatus, type JobStatus } from "@/lib/rules";
import { requireUser } from "@/lib/session";
import { pick } from "@/lib/site";

export const dynamic = "force-dynamic";

const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00.000Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);

/** Dispatch board for one day: a column per team plus the unassigned visits. */
export default async function Dispatch({ params, searchParams }: PageProps<"/[lang]/admin/dispatch">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const todayIso = new Date().toISOString().slice(0, 10);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(one(sp.date)) ? one(sp.date) : todayIso;
  const err = one(sp.err);
  const d = await getDictionary(lang);
  const t = d.admin.dispatch;
  const [teams, jobs] = await Promise.all([
    db.team.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.job.findMany({ where: { date: new Date(`${date}T00:00:00.000Z`), status: { not: "CANCELLED" } }, include: { quote: { include: { customer: true, serviceType: true } } }, orderBy: { startMin: "asc" } }),
  ]);
  const errors = d.admin.requests.error as Record<string, string>;

  const card = (j: (typeof jobs)[number]) => {
    const next = nextJobStatus(j.status as JobStatus);
    return (
      <li key={j.id} className="rounded border border-line bg-white p-2 text-sm" data-testid="dispatch-card">
        <p className="font-mono font-bold">{hm(j.startMin)}–{hm(j.startMin + j.durationMin)}</p>
        <p>{j.quote.customer.name} · #{j.quote.quoteNo}</p>
        <p className="text-muted">{pick(j.quote.serviceType, "name", lang)} · {j.quote.postcode}</p>
        <p className="font-semibold" data-testid="job-status">{d.request.jobStatus[j.status]}</p>
        {j.teamId == null && (
          <form action={assignAction.bind(null, lang, j.id)} className="mt-1 flex flex-wrap gap-1">
            <label className="sr-only" htmlFor={`as-${j.id}`}>{t.pick}</label>
            <select id={`as-${j.id}`} name="teamId" className="field !min-h-[32px] !py-0 text-sm" defaultValue="">
              <option value="" disabled>{t.pick}</option>
              {teams.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
            </select>
            <button className="btn !min-h-[32px] !px-2 !text-xs">{t.assign}</button>
          </form>
        )}
        <div className="mt-1 flex flex-wrap gap-1">
          {next && (
            <form action={moveJobAction.bind(null, lang, j.id, next)}>
              <button className="btn !min-h-[32px] !px-2 !text-xs">{t.advance}: {d.request.jobStatus[next]}</button>
            </form>
          )}
          {(j.status === "SCHEDULED" || j.status === "ASSIGNED") && (
            <form action={moveJobAction.bind(null, lang, j.id, "CANCELLED")}><button className="btn btn-danger !min-h-[32px] !px-2 !text-xs">{t.cancel}</button></form>
          )}
        </div>
      </li>
    );
  };

  const unassigned = jobs.filter((j) => j.teamId == null);
  return (
    <div>
      <AutoRefresh seconds={15} />
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link className="btn btn-ghost" href={`/${lang}/admin/dispatch?date=${addDays(date, -1)}`}>{t.prev}</Link>
        <Link className="btn btn-ghost" href={`/${lang}/admin/dispatch`}>{t.today}</Link>
        <Link className="btn btn-ghost" href={`/${lang}/admin/dispatch?date=${addDays(date, 1)}`}>{t.next}</Link>
        <span className="mx-2 font-semibold">{d.days[new Date(`${date}T00:00:00.000Z`).getUTCDay()]} {date}</span>
      </div>
      {err && <p className="err mt-3 text-base" role="alert">{errors[err] ?? err}</p>}

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {teams.map((tm) => {
          const mine = jobs.filter((j) => j.teamId === tm.id);
          return (
            <section key={tm.id} className="rounded border border-line bg-surface p-3" aria-label={tm.name}>
              <h2 className="font-bold">{tm.name}</h2>
              {mine.length === 0 ? <p className="mt-2 text-sm text-muted">{t.empty}</p> : <ul className="mt-2 grid gap-2">{mine.map(card)}</ul>}
            </section>
          );
        })}
        <section className="rounded border-2 border-dashed border-line bg-surface p-3" aria-label={t.unassigned}>
          <h2 className="font-bold">{t.unassigned}</h2>
          {unassigned.length === 0 ? <p className="mt-2 text-sm text-muted">{t.empty}</p> : <ul className="mt-2 grid gap-2">{unassigned.map(card)}</ul>}
        </section>
      </div>
    </div>
  );
}
