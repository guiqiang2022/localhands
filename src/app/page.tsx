import Link from "next/link";
import { SearchForm } from "@/components/search-form";
import { getServerLocale } from "@/lib/i18n/server";
import { getMessages } from "@/messages";

export default async function HomePage() {
  const locale = await getServerLocale();
  const t = getMessages(locale);

  return (
    <div className="home-page">
      <section className="hero shell">
        <div className="hero-copy">
          <p className="kicker">{t.home.kicker}</p>
          <h1>{t.home.title}</h1>
          <p className="hero-lead">{t.home.lead}</p>
          <SearchForm variant="hero" />
        </div>
        <div className="hero-art" aria-hidden="true">
          <span className="hero-art-ring hero-art-ring-one" />
          <span className="hero-art-ring hero-art-ring-two" />
          <span className="hero-art-ring hero-art-ring-three" />
          <span className="hero-art-pin" />
          <span className="hero-art-dot hero-art-dot-one" />
          <span className="hero-art-dot hero-art-dot-two" />
          <span className="hero-art-dot hero-art-dot-three" />
          <span className="hero-chip hero-chip-one">{t.home.chipOne}</span>
          <span className="hero-chip hero-chip-two">{t.home.chipTwo}</span>
          <span className="hero-chip hero-chip-three">{t.home.chipThree}</span>
          <span className="hero-art-caption">{t.home.decorativeLabel}</span>
        </div>
      </section>

      <section className="how shell" aria-labelledby="how-title">
        <div className="section-heading">
          <p className="kicker">{t.home.howKicker}</p>
          <h2 id="how-title">{t.home.howTitle}</h2>
        </div>
        <ol className="how-grid">
          <li className="how-step">
            <span className="how-number" aria-hidden="true">
              1
            </span>
            <h3>{t.home.stepOneTitle}</h3>
            <p>{t.home.stepOneBody}</p>
          </li>
          <li className="how-step">
            <span className="how-number" aria-hidden="true">
              2
            </span>
            <h3>{t.home.stepTwoTitle}</h3>
            <p>{t.home.stepTwoBody}</p>
          </li>
          <li className="how-step">
            <span className="how-number" aria-hidden="true">
              3
            </span>
            <h3>{t.home.stepThreeTitle}</h3>
            <p>{t.home.stepThreeBody}</p>
          </li>
        </ol>
      </section>

      <section className="provider-invite shell" aria-labelledby="provider-title">
        <div>
          <p className="kicker kicker-light">{t.home.howKicker}</p>
          <h2 id="provider-title">{t.home.providerTitle}</h2>
          <p>{t.home.providerBody}</p>
        </div>
        <Link href="/provider/onboarding" className="btn provider-cta">
          {t.home.providerCta}
        </Link>
      </section>
    </div>
  );
}
