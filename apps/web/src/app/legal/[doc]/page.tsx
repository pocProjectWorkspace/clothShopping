import { LEGAL_DOCUMENTS, legalDocument, t } from '@kapda/catalog';
import type { LegalDocumentKind } from '@kapda/catalog';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { PageHeader } from '@/components/PageHeader';
import { market, marketCode } from '@/lib/market';

/** Privacy policy, terms of sale and returns policy for this market (T6.9b). */
export function generateStaticParams() {
  return LEGAL_DOCUMENTS.map((doc) => ({ doc }));
}

function kindOf(doc: string): LegalDocumentKind | null {
  return (LEGAL_DOCUMENTS as readonly string[]).includes(doc) ? (doc as LegalDocumentKind) : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ doc: string }>;
}): Promise<Metadata> {
  const kind = kindOf((await params).doc);
  return { title: kind ? legalDocument(marketCode, kind).title : t('notFound.title') };
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const kind = kindOf((await params).doc);
  if (!kind) notFound();
  const doc = legalDocument(marketCode, kind);
  return (
    <main>
      <PageHeader title={doc.title} backHref="/account" />
      <article className="flex flex-col gap-5 px-4 pb-8 text-ink">
        <p className="text-xs font-semibold text-muted">
          {t('legal.version', { version: doc.version, market: market.name })}
        </p>
        {doc.sections.map((section) => (
          <section key={section.heading} className="flex flex-col gap-2">
            <h2 className="text-base font-extrabold">{section.heading}</h2>
            {section.paragraphs.map((p) => (
              <p key={p} className="text-sm leading-relaxed text-muted">
                {p}
              </p>
            ))}
          </section>
        ))}
      </article>
    </main>
  );
}
