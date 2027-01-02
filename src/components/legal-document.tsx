import Link from "next/link";
import type { ReactNode } from "react";

export interface LegalSection {
  heading: string;
  paragraphs: string[];
  bullets: string[];
}

export function LegalDocument({
  title,
  lead,
  updatedLabel,
  updated,
  sections,
  contactTitle,
  contactBody,
  contactEmail,
  emailAction,
  emailSubject,
  secondaryHref,
  secondaryLabel,
  intro,
}: {
  title: string;
  lead: string;
  updatedLabel: string;
  updated: string;
  sections: LegalSection[];
  contactTitle: string;
  contactBody: string;
  contactEmail: string;
  emailAction?: string;
  emailSubject?: string;
  secondaryHref: string;
  secondaryLabel: string;
  intro?: ReactNode;
}) {
  const emailHref = `mailto:${contactEmail}?subject=${encodeURIComponent(
    emailSubject ?? "LocalHands privacy request",
  )}`;

  return (
    <article className="legal-page shell" aria-labelledby="legal-title">
      <header className="legal-header">
        <p className="kicker">LocalHands</p>
        <h1 id="legal-title">{title}</h1>
        <p className="page-lead">{lead}</p>
        <p className="legal-updated">
          {updatedLabel}: <time dateTime="2027-01-02">{updated}</time>
        </p>
      </header>

      {intro}

      <div className="legal-sections">
        {sections.map((section) => (
          <section className="legal-section" key={section.heading}>
            <h2>{section.heading}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {section.bullets.length > 0 && (
              <ul>
                {section.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <section className="legal-contact panel" aria-labelledby="legal-contact-title">
        <h2 id="legal-contact-title">{contactTitle}</h2>
        <p>{contactBody}</p>
        <div className="legal-contact-actions">
          {emailAction && (
            <a className="btn btn-primary" href={emailHref}>
              {emailAction}
            </a>
          )}
          <a className="legal-email" href={`mailto:${contactEmail}`}>
            {contactEmail}
          </a>
          <Link className="legal-secondary-link" href={secondaryHref}>
            {secondaryLabel}
          </Link>
        </div>
      </section>
    </article>
  );
}
