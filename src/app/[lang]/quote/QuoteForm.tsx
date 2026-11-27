"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkPostcode, previewEstimate, submitRequest } from "./actions";

type Dict = {
  service: string; property: string; rooms: string; size: string; frequency: string; addons: string; estimate: string; duration: string; disclaimer: string; calculating: string; recurring: string;
  address: string; postcode: string; city: string; areaOk: string; areaNo: string; access: string; date: string; window: string; morning: string; afternoon: string;
  you: string; name: string; email: string; phone: string; submit: string; submitting: string; privacy: string; errors: Record<string, string>;
};
type Opt = { id: string; name: string; sub?: string; recurring?: boolean };

const euro = (c: number, lang: string) => new Intl.NumberFormat(`${lang}-BE`, { style: "currency", currency: "EUR" }).format(c / 100);
const hm = (min: number) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
const inDaysStr = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

export function QuoteForm({ lang, dict, services, properties, frequencies, addOns }: { lang: "en" | "nl" | "fr"; dict: Dict; services: Opt[]; properties: Opt[]; frequencies: Opt[]; addOns: Opt[] }) {
  const router = useRouter();
  const [serviceTypeId, setService] = useState(services[0]?.id ?? "");
  const [propertyTypeId, setProperty] = useState(properties[0]?.id ?? "");
  const [frequencyId, setFrequency] = useState(frequencies[0]?.id ?? "");
  const [rooms, setRooms] = useState(3);
  const [sizeM2, setSize] = useState(80);
  const [picked, setPicked] = useState<string[]>([]);
  const [est, setEst] = useState<{ priceCents: number; durationMin: number } | null>(null);
  const [f, setF] = useState({ addressLine: "", postcode: "", city: "", accessNotes: "", preferredDate: "", preferredWindow: "MORNING", customerName: "", customerEmail: "", customerPhone: "" });
  const [area, setArea] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const recurring = frequencies.find((x) => x.id === frequencyId)?.recurring ?? false;

  useEffect(() => {
    let cancelled = false;
    // Intentional: show "calculating" while the server recomputes the estimate.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEst(null);
    const t = setTimeout(() => previewEstimate({ serviceTypeId, propertyTypeId, frequencyId, rooms, sizeM2, addOnIds: picked }).then((r) => !cancelled && r.ok && setEst({ priceCents: r.priceCents, durationMin: r.durationMin })), 200);
    return () => { cancelled = true; clearTimeout(t); };
  }, [serviceTypeId, propertyTypeId, frequencyId, rooms, sizeM2, picked]);
  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setArea(null);
    const t = setTimeout(() => checkPostcode(f.postcode).then((r) => !cancelled && setArea(r)), 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [f.postcode]);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (f.customerName.trim().length < 2) return setError("name");
    if (!/^\S+@\S+\.\S+$/.test(f.customerEmail.trim())) return setError("email");
    if (f.addressLine.trim().length < 3 || f.postcode.trim().length < 3 || f.city.trim().length < 2) return setError("address");
    if (area === false) return setError("area");
    if (!f.preferredDate) return setError("date");
    start(async () => {
      const res = await submitRequest({
        serviceTypeId, propertyTypeId, frequencyId, rooms, sizeM2, addOnIds: picked, ...f,
        accessNotes: f.accessNotes || undefined, customerPhone: f.customerPhone || undefined, locale: lang,
      });
      if (res.ok) router.push(`/${lang}/request/${res.token}`);
      else setError(res.error);
    });
  }

  const radio = "flex cursor-pointer items-center gap-3 rounded border border-line bg-white p-3 has-[:checked]:border-charcoal has-[:checked]:ring-2 has-[:checked]:ring-brass";
  const fieldErr = (k: string) => error === k && <p className="err" role="alert">{dict.errors[k]}</p>;
  const radios = (legend: string, name: string, opts: Opt[], value: string, onChange: (id: string) => void) => (
    <fieldset className="card">
      <legend className="px-1 text-lg font-bold">{legend}</legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup">
        {opts.map((o) => (
          <label key={o.id} className={radio}>
            <input type="radio" name={name} className="size-5" checked={value === o.id} onChange={() => onChange(o.id)} />
            <span className="flex-1"><span className="font-semibold">{o.name}</span>{o.sub && <span className="block text-xs text-muted">{o.sub}</span>}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <form onSubmit={submit} noValidate className="grid gap-6">
      {radios(dict.service, "service", services, serviceTypeId, setService)}
      {radios(dict.property, "property", properties, propertyTypeId, setProperty)}
      <fieldset className="card">
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="rooms">{dict.rooms}</label><input id="rooms" type="number" min={1} max={12} className="field max-w-[140px]" value={rooms} onChange={(e) => setRooms(Number(e.target.value) || 1)} /></div>
          <div><label className="label" htmlFor="size">{dict.size}</label><input id="size" type="number" min={15} max={1000} className="field max-w-[140px]" value={sizeM2} onChange={(e) => setSize(Number(e.target.value) || 15)} />{fieldErr("size")}</div>
        </div>
      </fieldset>
      {radios(dict.frequency, "frequency", frequencies, frequencyId, setFrequency)}
      <fieldset className="card">
        <legend className="px-1 text-lg font-bold">{dict.addons}</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {addOns.map((o) => (
            <label key={o.id} className={radio}>
              <input type="checkbox" className="size-5" checked={picked.includes(o.id)} onChange={() => toggle(o.id)} />
              <span className="flex-1"><span className="font-semibold">{o.name}</span></span>
              <span className="text-sm text-muted">{o.sub}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <section className="card border-2 border-charcoal" aria-live="polite" aria-label={dict.estimate}>
        <p className="text-sm text-muted">{dict.estimate}</p>
        <p className="text-4xl font-bold" data-testid="estimate">{est ? euro(est.priceCents, lang) : dict.calculating}</p>
        {est && <p className="text-sm" data-testid="duration">{dict.duration}: {hm(est.durationMin)}</p>}
        {recurring && <p className="mt-1 text-sm font-semibold">{dict.recurring}</p>}
        <p className="mt-2 text-sm text-muted">{dict.disclaimer}</p>
      </section>

      <fieldset className="card">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label" htmlFor="addressLine">{dict.address}</label><input id="addressLine" className="field" autoComplete="street-address" value={f.addressLine} onChange={set("addressLine")} />{fieldErr("address")}</div>
          <div><label className="label" htmlFor="postcode">{dict.postcode}</label><input id="postcode" className="field" inputMode="numeric" maxLength={10} autoComplete="postal-code" value={f.postcode} onChange={set("postcode")} /></div>
          <div><label className="label" htmlFor="city">{dict.city}</label><input id="city" className="field" autoComplete="address-level2" value={f.city} onChange={set("city")} /></div>
          <p className="min-h-6 sm:col-span-2" role="status" aria-live="polite">
            {area === true && <span className="font-semibold text-ok">{dict.areaOk}</span>}
            {area === false && <span className="err">{dict.areaNo}</span>}
            {fieldErr("area")}
          </p>
          <div className="sm:col-span-2"><label className="label" htmlFor="accessNotes">{dict.access}</label><textarea id="accessNotes" className="field" rows={2} maxLength={300} value={f.accessNotes} onChange={set("accessNotes")} />{fieldErr("notes")}</div>
          <div><label className="label" htmlFor="preferredDate">{dict.date}</label><input id="preferredDate" type="date" className="field" min={inDaysStr(1)} max={inDaysStr(120)} value={f.preferredDate} onChange={set("preferredDate")} />{fieldErr("date")}</div>
          <div>
            <label className="label" htmlFor="preferredWindow">{dict.window}</label>
            <select id="preferredWindow" className="field" value={f.preferredWindow} onChange={set("preferredWindow")}>
              <option value="MORNING">{dict.morning}</option>
              <option value="AFTERNOON">{dict.afternoon}</option>
            </select>
          </div>
        </div>
      </fieldset>

      <fieldset className="card">
        <legend className="px-1 text-lg font-bold">{dict.you}</legend>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="customerName">{dict.name}</label><input id="customerName" className="field" autoComplete="name" value={f.customerName} onChange={set("customerName")} />{fieldErr("name")}</div>
          <div><label className="label" htmlFor="customerEmail">{dict.email}</label><input id="customerEmail" type="email" className="field" autoComplete="email" value={f.customerEmail} onChange={set("customerEmail")} />{fieldErr("email")}</div>
          <div><label className="label" htmlFor="customerPhone">{dict.phone}</label><input id="customerPhone" type="tel" className="field" autoComplete="tel" value={f.customerPhone} onChange={set("customerPhone")} /></div>
        </div>
        <p className="mt-3 text-sm text-muted">{dict.privacy}</p>
      </fieldset>

      {error === "generic" && <p className="err text-base" role="alert">{dict.errors.generic}</p>}
      <button type="submit" className="btn w-full sm:w-auto" disabled={pending}>{pending ? dict.submitting : dict.submit}</button>
    </form>
  );
}
