import { LegalDocument } from "@/components/legal-document";
import { getServerLocale } from "@/lib/i18n/server";
import { getMessages } from "@/messages";

export default async function DataDeletionPage() {
  const locale = await getServerLocale();
  const t = getMessages(locale);
  const d = t.dataDeletion;
  const emailHref = `mailto:${d.contactEmail}?subject=${encodeURIComponent(d.emailSubject)}`;
  return (
    <LegalDocument
      {...d}
      secondaryHref="/privacy"
      intro={
        <section className="deletion-guide panel" aria-labelledby="deletion-guide-title">
          <p className="kicker">LocalHands</p>
          <h2 id="deletion-guide-title">{d.quickTitle}</h2>
          <ol className="deletion-steps">
            {d.quickSteps.map((step) => <li key={step}>{step}</li>)}
          </ol>
          <a className="btn btn-primary" href={emailHref}>{d.quickEmailAction}</a>
          <h2>{d.quickRetentionTitle}</h2>
          <ul className="deletion-retention">
            {d.quickRetention.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>
      }
    />
  );
}
