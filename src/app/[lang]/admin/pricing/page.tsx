import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { savePricing } from "../actions";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { pick } from "@/lib/site";

export const dynamic = "force-dynamic";

const eur = (c: number) => (c / 100).toFixed(2);
const mult = (bp: number) => (bp / 10000).toFixed(2);

export default async function PricingAdmin({ params }: PageProps<"/[lang]/admin/pricing">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER"]);
  const d = await getDictionary(lang);
  const t = d.admin.pricing;
  const [services, properties, frequencies, addOns] = await Promise.all([
    db.serviceType.findMany({ orderBy: { sortOrder: "asc" } }),
    db.propertyType.findMany({ orderBy: { sortOrder: "asc" } }),
    db.frequency.findMany({ orderBy: { sortOrder: "asc" } }),
    db.addOn.findMany({ orderBy: { priceCents: "asc" } }),
  ]);
  const active = (checked: boolean) => <label className="flex min-h-[44px] items-center gap-2"><input type="checkbox" name="active" defaultChecked={checked} className="size-5" /> {t.active}</label>;
  const field = (id: string, name: string, label: string, value: string, step = "0.01") => (
    <div><label className="label" htmlFor={`${name}-${id}`}>{label}</label><input id={`${name}-${id}`} name={name} type="number" min={0} step={step} defaultValue={value} className="field" /></div>
  );
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>

      <h2 className="mt-8 text-2xl font-bold">{t.services}</h2>
      <ul className="mt-3 grid gap-3">
        {services.map((s) => (
          <li key={s.id} className="card">
            <form action={savePricing.bind(null, lang)} className="grid items-end gap-3 sm:grid-cols-[1fr_120px_120px_120px_auto_auto]">
              <input type="hidden" name="kind" value="service" /><input type="hidden" name="id" value={s.id} />
              <p className="py-2 font-semibold">{pick(s, "name", lang)}</p>
              {field(s.id, "base", t.base, eur(s.baseCents))}
              {field(s.id, "perRoom", t.perRoom, eur(s.perRoomCents))}
              {field(s.id, "perM2", t.perM2, eur(s.perM2Cents), "0.05")}
              {active(s.active)}
              <button className="btn">{t.save}</button>
            </form>
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-2xl font-bold">{t.properties}</h2>
      <ul className="mt-3 grid gap-3">
        {properties.map((p) => (
          <li key={p.id} className="card">
            <form action={savePricing.bind(null, lang)} className="grid items-end gap-3 sm:grid-cols-[1fr_160px_auto]">
              <input type="hidden" name="kind" value="property" /><input type="hidden" name="id" value={p.id} />
              <p className="py-2 font-semibold">{pick(p, "name", lang)}</p>
              {field(p.id, "multiplier", t.multiplier, mult(p.multiplierBp), "0.05")}
              <button className="btn">{t.save}</button>
            </form>
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-2xl font-bold">{t.frequencies}</h2>
      <ul className="mt-3 grid gap-3">
        {frequencies.map((f) => (
          <li key={f.id} className="card">
            <form action={savePricing.bind(null, lang)} className="grid items-end gap-3 sm:grid-cols-[1fr_160px_auto]">
              <input type="hidden" name="kind" value="frequency" /><input type="hidden" name="id" value={f.id} />
              <p className="py-2 font-semibold">{pick(f, "name", lang)}</p>
              {field(f.id, "multiplier", t.factor, mult(f.factorBp), "0.01")}
              <button className="btn">{t.save}</button>
            </form>
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-2xl font-bold">{t.addons}</h2>
      <ul className="mt-3 grid gap-3">
        {addOns.map((a) => (
          <li key={a.id} className="card">
            <form action={savePricing.bind(null, lang)} className="grid items-end gap-3 sm:grid-cols-[1fr_140px_auto_auto]">
              <input type="hidden" name="kind" value="addon" /><input type="hidden" name="id" value={a.id} />
              <p className="py-2 font-semibold">{pick(a, "name", lang)}</p>
              {field(a.id, "price", t.price, eur(a.priceCents))}
              {active(a.active)}
              <button className="btn">{t.save}</button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
