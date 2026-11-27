import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "./dictionaries";
import { alternates, siteUrl } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return {
    title: d.meta.homeTitle,
    description: d.meta.homeDesc,
    alternates: alternates(lang),
    openGraph: { title: d.meta.homeTitle, description: d.meta.homeDesc, url: `/${lang}`, locale: lang },
    twitter: { title: d.meta.homeTitle, description: d.meta.homeDesc },
  };
}

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);

  // Structured data only states what the demo contains. No address, rating or phone is invented.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "HomeAndConstructionBusiness",
    additionalType: "https://schema.org/CleaningService",
    name: "CleanDesk Demo Cleaning",
    description: d.meta.homeDesc,
    url: `${siteUrl}/${lang}`,
    inLanguage: lang,
  };
  const steps = [[d.home.step1, d.home.step1d], [d.home.step2, d.home.step2d], [d.home.step3, d.home.step3d]];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <section className="bg-charcoal text-[#f0faf8]">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:py-24">
          <div>
            <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-[#8fe3d8]">{d.home.eyebrow}</p>
            <h1 className="text-4xl font-bold leading-tight md:text-6xl">{d.home.title}</h1>
            <p className="mt-5 max-w-lg text-lg text-[#cfe6e2]">{d.home.lead}</p>
            <Link href={`/${lang}/quote`} className="btn mt-8 !bg-[#8fe3d8] !border-[#8fe3d8] !text-[#0e3b38]">{d.home.cta}</Link>
          </div>
          <div aria-hidden="true" className="mx-auto w-full max-w-sm">
            <svg viewBox="0 0 320 260" className="h-auto w-full">
              <rect width="320" height="260" rx="10" fill="#14504c" />
              <path d="M70 220L190 40" stroke="#8fe3d8" strokeWidth="14" strokeLinecap="round" />
              <path d="M160 70c34-12 58 12 66 48" fill="none" stroke="#f0faf8" strokeWidth="8" strokeLinecap="round" />
              <path d="M240 40l6 14 14 6-14 6-6 14-6-14-14-6 14-6z" fill="#f0faf8" />
              <path d="M60 90l4 9 9 4-9 4-4 9-4-9-9-4 9-4z" fill="#f0faf8" opacity=".7" />
              <circle cx="250" cy="200" r="16" fill="#8fe3d8" opacity=".5" />
              <circle cx="276" cy="176" r="8" fill="#8fe3d8" opacity=".5" />
            </svg>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14" aria-label="How it works">
        <ol className="grid gap-6 md:grid-cols-3">
          {steps.map(([t, text], i) => (
            <li key={t} className="card">
              <span className="grid size-10 place-items-center rounded-full bg-charcoal font-display text-xl text-white">{i + 1}</span>
              <h2 className="mt-3 text-xl font-bold">{t}</h2>
              <p className="mt-2 text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-4 md:grid-cols-2">
        <div className="card"><h2 className="text-xl font-bold">{d.home.areasTitle}</h2><p className="mt-2">{d.home.areas}</p></div>
        <div className="card"><h2 className="text-xl font-bold">{d.home.privacyTitle}</h2><p className="mt-2 text-muted">{d.home.privacy}</p></div>
      </section>
    </>
  );
}
