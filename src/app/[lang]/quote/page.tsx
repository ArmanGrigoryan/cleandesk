import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { QuoteForm } from "./QuoteForm";
import { db } from "@/lib/db";
import { alternates, formatPrice, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/quote">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return {
    title: d.meta.quoteTitle,
    description: d.meta.quoteDesc,
    alternates: alternates(lang, "/quote"),
    openGraph: { title: d.meta.quoteTitle, description: d.meta.quoteDesc, url: `/${lang}/quote`, locale: lang },
  };
}

export default async function QuotePage({ params }: PageProps<"/[lang]/quote">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const [services, properties, frequencies, addOns] = await Promise.all([
    db.serviceType.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    db.propertyType.findMany({ orderBy: { sortOrder: "asc" } }),
    db.frequency.findMany({ orderBy: { sortOrder: "asc" } }),
    db.addOn.findMany({ where: { active: true }, orderBy: { priceCents: "asc" } }),
  ]);
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="mb-8 text-4xl font-bold">{d.quote.title}</h1>
      <QuoteForm
        lang={lang}
        dict={d.quote}
        services={services.map((s) => ({ id: s.id, name: pick(s, "name", lang), sub: pick(s, "desc", lang) }))}
        properties={properties.map((p) => ({ id: p.id, name: pick(p, "name", lang) }))}
        frequencies={frequencies.map((f) => ({ id: f.id, name: pick(f, "name", lang), recurring: f.intervalDays != null }))}
        addOns={addOns.map((a) => ({ id: a.id, name: pick(a, "name", lang), sub: `+${formatPrice(a.priceCents, lang)}` }))}
      />
    </div>
  );
}
