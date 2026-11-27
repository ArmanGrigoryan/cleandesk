import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { saveArea, saveSettings } from "../actions";
import { getSettings } from "@/lib/cleaning";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export default async function TeamsAdmin({ params }: PageProps<"/[lang]/admin/teams">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER"]);
  const d = await getDictionary(lang);
  const t = d.admin.teams;
  const [areas, teams, settings] = await Promise.all([db.serviceArea.findMany({ orderBy: { name: "asc" } }), db.team.findMany({ orderBy: { name: "asc" } }), getSettings()]);
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>

      <h2 className="mt-8 text-2xl font-bold">{t.areas}</h2>
      <ul className="mt-3 grid gap-3">
        {areas.map((a) => (
          <li key={a.id} className="card">
            <form action={saveArea.bind(null, lang)} className="grid items-end gap-3 sm:grid-cols-[1fr_2fr_auto_auto]">
              <input type="hidden" name="id" value={a.id} />
              <p className="py-2 font-semibold">{a.name}</p>
              <div><label className="label" htmlFor={`pc-${a.id}`}>{t.postcodes}</label><input id={`pc-${a.id}`} name="postcodes" defaultValue={a.postcodes} className="field" /></div>
              <label className="flex min-h-[44px] items-center gap-2"><input type="checkbox" name="active" defaultChecked={a.active} className="size-5" /> {t.active}</label>
              <button className="btn">{t.save}</button>
            </form>
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-2xl font-bold">{t.teams}</h2>
      <ul className="mt-3 flex flex-wrap gap-2">{teams.map((tm) => <li key={tm.id} className="card py-2">{tm.name}</li>)}</ul>

      <form action={saveSettings.bind(null, lang)} className="card mt-8 grid max-w-xl gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div><label className="label" htmlFor="dayStart">{t.dayStart}</label><input id="dayStart" name="dayStart" type="time" defaultValue={hm(settings.dayStartMin)} className="field" /></div>
          <div><label className="label" htmlFor="dayEnd">{t.dayEnd}</label><input id="dayEnd" name="dayEnd" type="time" defaultValue={hm(settings.dayEndMin)} className="field" /></div>
          <div><label className="label" htmlFor="seriesVisits">{t.series}</label><input id="seriesVisits" name="seriesVisits" type="number" min={1} max={26} defaultValue={settings.seriesVisits} className="field" /></div>
        </div>
        <button className="btn w-fit">{t.save}</button>
      </form>
    </div>
  );
}
