"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "./auth-provider";
import { LanguageSwitch } from "./language-switch";
import { useI18n } from "./i18n-provider";

function BrandMark() {
  return (
    <svg
      className="brand-mark"
      viewBox="0 0 32 32"
      width="32"
      height="32"
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="10" fill="#2453e6" />
      <circle
        cx="16"
        cy="14.5"
        r="7.25"
        fill="none"
        stroke="#ffd447"
        strokeWidth="2.25"
      />
      <circle cx="16" cy="14.5" r="2.75" fill="#ffd447" />
      <path
        d="M16 21.5V27"
        stroke="#ffd447"
        strokeWidth="2.25"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SiteHeader() {
  const { t, locale } = useI18n();
  const { user, loading, signOutUser, isProvider } = useAuth();
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const links = [
    { href: "/search", label: t.nav.findHelp },
    { href: "/provider/onboarding", label: t.nav.offer },
    { href: "/dashboard", label: t.nav.bookings },
    ...(isProvider
      ? [{ href: "/service-requests", label: t.nav.serviceRequests }]
      : []),
  ];

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOutUser();
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const accountName = user?.isAnonymous
    ? t.nav.guest
    : user?.displayName || user?.email || "LocalHands";

  return (
    <header className="site-header">
      <div className="shell header-row">
        <Link href="/" className="brand" aria-label={t.nav.home}>
          <BrandMark />
          <span>LocalHands</span>
        </Link>
        <nav className="site-nav" aria-label={t.nav.primary}>
          <ul>
            {links.map((link) => {
              const active =
                pathname === link.href ||
                pathname.startsWith(`${link.href}/`);
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                  >
                    {link.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="header-actions">
          <LanguageSwitch />
          {loading ? (
            <span className="auth-loading" aria-hidden="true" />
          ) : user ? (
            <>
              <span
                className="auth-chip"
                title={`${t.nav.signedInAs}: ${accountName}`}
                lang={locale}
              >
                {accountName}
              </span>
              <button
                type="button"
                className="link-button"
                onClick={handleSignOut}
                disabled={signingOut}
              >
                {t.nav.signOut}
              </button>
            </>
          ) : (
            <Link href="/sign-in" className="btn btn-primary btn-small">
              {t.nav.signIn}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
