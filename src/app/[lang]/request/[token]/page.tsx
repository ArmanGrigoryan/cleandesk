import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { CancelButton } from "./CancelButton";
import { AutoRefresh } from "@/components/AutoRefresh";
import { db } from "@/lib/db";
import { formatPrice, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

// Private page: never indexed.
export const metadata: Metadata = { robots: { index: false, follow: false } };

const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const FLOW = ["REQUESTED", "QUOTED", "SCHEDULED"] as const;

export default async function RequestPage({ params }: PageProps<"/[lang]/request/[token]">) {
  const { lang, token } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const q = await db.quote.findUnique({
    where: { token },
    include: { customer: true, serviceType: true, propertyType: true, frequency: true, addOns: { include: { addOn: true } }, jobs: { orderBy: { seq: "asc" }, include: { team: true } } },
  });
  if (!q) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <h1 className="text-3xl font-bold">{d.request.notFound}</h1>
      </div>
    );
  }
  const date = (x: Date) => new Intl.DateTimeFormat(lang, { dateStyle: "full", timeZone: "UTC" }).format(x);
  const idx = (FLOW as readonly string[]).indexOf(q.status);
  const cancelled = q.status === "CANCELLED";
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <AutoRefresh seconds={10} enabled={!cancelled} />
      <h1 className="text-4xl font-bold">{d.request.title}</h1>
      <p className="mt-3 text-lg">{d.request.thanks.replace("{name}", q.customer.name.split(" ")[0])}</p>
      <p className="mt-1 font-mono">{d.request.number} #{q.quoteNo}</p>

      <h2 className="mt-6 text-lg font-bold">{d.request.progress}</h2>
      {cancelled ? (
        <p className="mt-2 font-semibold text-danger" data-testid="status">{d.request.status.CANCELLED}</p>
      ) : (
        <ol className="mt-2 grid gap-2" aria-label={d.request.progress}>
          {FLOW.map((s, i) => (
            <li key={s} aria-current={i === idx ? "step" : undefined} className={`flex items-center gap-3 rounded border p-2 ${i < idx ? "border-ok text-ok" : i === idx ? "border-charcoal bg-charcoal font-bold text-white" : "border-line text-muted"}`}>
              <span aria-hidden="true" className="grid size-6 place-items-center rounded-full border text-xs">{i < idx ? "✓" : i + 1}</span>
              <span {...(i === idx ? { "data-testid": "status" } : {})}>{d.request.status[s]}</span>
            </li>
          ))}
        </ol>
      )}

      <h2 className="mt-6 text-lg font-bold">{d.request.summary}</h2>
      <dl className="card mt-2 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        <dt className="font-semibold">{d.request.service}</dt><dd>{pick(q.serviceType, "name", lang)}</dd>
        <dt className="font-semibold">{d.request.property}</dt><dd>{pick(q.propertyType, "name", lang)}</dd>
        <dt className="font-semibold">{d.request.rooms}</dt><dd>{q.rooms}</dd>
        <dt className="font-semibold">{d.request.size}</dt><dd>{q.sizeM2} m²</dd>
        <dt className="font-semibold">{d.request.frequency}</dt><dd>{pick(q.frequency, "name", lang)}</dd>
        <dt className="font-semibold">{d.request.addons}</dt><dd>{q.addOns.length ? q.addOns.map((a) => pick(a.addOn, "name", lang)).join(", ") : d.request.none}</dd>
        <dt className="font-semibold">{d.request.address}</dt><dd>{q.addressLine}, {q.postcode} {q.city}</dd>
        {q.accessNotes && (<><dt className="font-semibold">{d.request.access}</dt><dd>{q.accessNotes}</dd></>)}
        <dt className="font-semibold">{d.request.preferred}</dt><dd>{date(q.preferredDate)}</dd>
        <dt className="font-semibold">{d.request.estimate}</dt>
        <dd><span data-testid="estimate">{formatPrice(q.priceCents, lang)}</span>{q.status !== "SCHEDULED" && <span className="block text-sm text-muted">{d.request.nonBinding}</span>}</dd>
      </dl>

      <h2 className="mt-6 text-lg font-bold">{d.request.visits}</h2>
      {q.jobs.length === 0 ? (
        <p className="mt-2 text-muted">{d.request.noVisits}</p>
      ) : (
        <ul className="mt-2 grid gap-2">
          {q.jobs.map((j) => (
            <li key={j.id} className="card flex flex-wrap justify-between gap-2 py-3" data-testid="visit">
              <span className="font-mono">{j.date.toISOString().slice(0, 10)} {hm(j.startMin)}–{hm(j.startMin + j.durationMin)}</span>
              <span>{j.team ? j.team.name : d.request.unassigned}</span>
              <span className="font-semibold">{d.request.jobStatus[j.status]}</span>
            </li>
          ))}
        </ul>
      )}

      {(q.status === "REQUESTED" || q.status === "QUOTED") && <CancelButton token={token} labels={d.request} />}
      {!cancelled && q.status !== "SCHEDULED" && <p className="mt-2 text-sm text-muted">{d.request.cancelNote}</p>}
      <p className="mt-6 text-sm text-muted">{d.request.keep} <span className="break-all font-mono">/{lang}/request/{token}</span></p>
      <p className="mt-1 text-sm text-muted">{d.request.emailNote}</p>
    </div>
  );
}
