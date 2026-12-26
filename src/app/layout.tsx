import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "./globals.css";
import { AuthProvider } from "@/components/auth-provider";
import { I18nProvider } from "@/components/i18n-provider";
import { SiteHeader } from "@/components/site-header";
import { getServerLocale } from "@/lib/i18n/server";
import { getMessages } from "@/messages";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const messages = getMessages(locale);
  return {
    title: messages.meta.title,
    description: messages.meta.description,
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getServerLocale();
  const messages = getMessages(locale);

  return (
    <html lang={locale} className="h-full">
      <body className="min-h-full flex flex-col">
        <a className="skip-link" href="#main-content">
          {messages.common.skipToContent}
        </a>
        <I18nProvider locale={locale} messages={messages}>
          <AuthProvider>
            <SiteHeader />
            <main id="main-content" className="flex-1">
              {children}
            </main>
            <footer className="site-footer">
              <div className="shell footer-row">
                <span className="footer-brand">LocalHands</span>
                <div className="footer-copy">
                  <p>{messages.footer.note}</p>
                  <nav
                    className="footer-legal-links"
                    aria-label={messages.footer.legalNav}
                  >
                    <Link href="/privacy">{messages.footer.privacy}</Link>
                    <Link href="/data-deletion">
                      {messages.footer.dataDeletion}
                    </Link>
                  </nav>
                </div>
              </div>
            </footer>
          </AuthProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
