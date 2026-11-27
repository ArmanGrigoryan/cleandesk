import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { db } from "@/lib/db";
import { alternates, formatPrice, pick, siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/services">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return {
    title: d.meta.servicesTitle,
    description: d.meta.servicesDesc,
    alternates: alternates(lang, "/services"),
    openGraph: { title: d.meta.servicesTitle, description: d.meta.servicesDesc, url: `/${lang}/services`, locale: lang },
  };
}

export default async function Services({ params }: PageProps<"/[lang]/services">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const [services, areas, frequencies] = await Promise.all([
    db.serviceType.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    db.serviceArea.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.frequency.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);
  // "From" price = smallest realistic job: 1 room, 30 m2, one-off apartment-equivalent.
  const from = (s: (typeof services)[number]) => s.baseCents + s.perRoomCents + s.perM2Cents * 30;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: services.map((s, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: { "@type": "Service", name: pick(s, "name", lang), description: pick(s, "desc", lang), offers: { "@type": "Offer", priceCurrency: "EUR", price: (from(s) / 100).toFixed(2), url: `${siteUrl}/${lang}/quote` } },
    })),
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <h1 className="text-4xl font-bold">{d.services.title}</h1>
      <ul className="mt-8 grid gap-4 md:grid-cols-2">
        {services.map((s) => (
          <li key={s.id} className="card flex flex-col">
            <h2 className="text-xl font-bold">{pick(s, "name", lang)} <span className="ml-2 rounded bg-charcoal px-2 py-0.5 align-middle text-xs font-semibold text-white">{s.commercial ? d.services.commercial : d.services.residential}</span></h2>
            <p className="mt-2 flex-1 text-muted">{pick(s, "desc", lang)}</p>
            <p className="mt-3 text-sm">{d.services.from}</p>
            <p className="text-2xl font-bold">{formatPrice(from(s), lang)}</p>
            <Link href={`/${lang}/quote`} className="btn mt-3 w-fit">{d.services.book}</Link>
          </li>
        ))}
      </ul>

      <h2 className="mt-10 text-2xl font-bold">{d.services.howTitle}</h2>
      <p className="mt-2 text-muted">{d.services.how}</p>
      <h3 className="mt-6 text-lg font-bold">{d.services.frequencyTitle}</h3>
      <ul className="mt-2 grid gap-1">
        {frequencies.map((f) => <li key={f.id}>{pick(f, "name", lang)}</li>)}
      </ul>

      <h2 className="mt-10 text-2xl font-bold">{d.services.areasTitle}</h2>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {areas.map((a) => (
          <li key={a.id} className="card py-3"><strong>{a.name}</strong><br /><span className="font-mono text-sm text-muted">{a.postcodes.split(",").join(", ")}</span></li>
        ))}
      </ul>
    </div>
  );
}
