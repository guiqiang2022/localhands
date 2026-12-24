"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { useAuth } from "@/components/auth-provider";
import { useI18n } from "@/components/i18n-provider";

function safeNextPath(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}

function GoogleMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.54-5.17 3.54-8.86z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.88-3c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.12-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.56.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.35.61 4.6 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.98 3.09C6.22 6.87 8.87 4.75 12 4.75z"
      />
    </svg>
  );
}

function AppleMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#12243a"
        d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"
      />
    </svg>
  );
}

function SignInLoading() {
  const { t } = useI18n();
  return (
    <div className="shell auth-shell">
      <p role="status">{t.common.loading}</p>
    </div>
  );
}

function SignInView() {
  const { t } = useI18n();
  const {
    user,
    loading,
    signInWithGoogle,
    signInWithApple,
    signInWithDevEmail,
  } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"));

  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [devEmail, setDevEmail] = useState("");
  const [devPassword, setDevPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace(next);
  }, [loading, user, next, router]);

  async function run(kind: string, action: () => Promise<void>) {
    setError(null);
    setPending(kind);
    try {
      await action();
    } catch (caught) {
      const code = (caught as { code?: string } | undefined)?.code ?? "";
      if (
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request"
      ) {
        setError(null);
      } else if (kind === "dev") {
        setError(t.auth.devError);
      } else if (
        code === "auth/operation-not-allowed" ||
        code === "auth/configuration-not-found"
      ) {
        setError(t.auth.providerNotEnabled);
      } else {
        setError(t.auth.error);
      }
    } finally {
      setPending(null);
    }
  }

  async function handleDevSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run("dev", () => signInWithDevEmail(devEmail.trim(), devPassword));
  }

  if (loading || (user && !error)) {
    return (
      <div className="shell auth-shell">
        <p role="status">{loading ? t.common.loading : t.auth.redirecting}</p>
      </div>
    );
  }

  return (
    <div className="shell auth-shell">
      <aside className="auth-intro" aria-hidden="true">
        <div className="auth-art">
          <span className="auth-art-ring auth-art-ring-one" />
          <span className="auth-art-ring auth-art-ring-two" />
          <span className="auth-art-ring auth-art-ring-three" />
          <span className="auth-art-pin" />
        </div>
        <p className="auth-kicker">LocalHands</p>
        <p className="auth-intro-title">{t.auth.introTitle}</p>
        <p className="auth-intro-copy">{t.auth.introCopy}</p>
      </aside>
      <section className="auth-card" aria-labelledby="signin-title">
        <p className="auth-card-kicker">LocalHands</p>
        <h1 id="signin-title">{t.auth.title}</h1>
        <p className="auth-lead">{t.auth.intro}</p>
        <div className="auth-provider-stack">
          <button
            type="button"
            className="auth-provider-button"
            onClick={() => void run("google", signInWithGoogle)}
            disabled={pending !== null}
          >
            <GoogleMark />
            <span>
              {pending === "google" ? t.auth.opening : t.auth.google}
            </span>
          </button>
          <button
            type="button"
            className="auth-provider-button"
            onClick={() => void run("apple", signInWithApple)}
            disabled={pending !== null}
          >
            <AppleMark />
            <span>
              {pending === "apple" ? t.auth.opening : t.auth.apple}
            </span>
          </button>
        </div>
        <div className="auth-divider" role="separator" aria-label={t.auth.or}>
          <span>{t.auth.or}</span>
        </div>
        {process.env.NEXT_PUBLIC_USE_EMULATORS === "1" && (
          <form className="auth-dev" onSubmit={handleDevSignIn}>
            <h2>{t.auth.devTitle}</h2>
            <p>{t.auth.devIntro}</p>
            <div className="field">
              <label className="label" htmlFor="dev-email">
                {t.auth.email}
              </label>
              <input
                className="input"
                id="dev-email"
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                value={devEmail}
                onChange={(event) => setDevEmail(event.target.value)}
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="dev-password">
                {t.auth.password}
              </label>
              <div className="password-row">
                <input
                  className="input"
                  id="dev-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={devPassword}
                  onChange={(event) => setDevPassword(event.target.value)}
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-pressed={showPassword}
                  aria-label={
                    showPassword
                      ? t.auth.hidePassword
                      : t.auth.showPassword
                  }
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? t.auth.hidePassword : t.auth.showPassword}
                </button>
              </div>
            </div>
            <button
              type="submit"
              className="btn btn-secondary"
              disabled={pending !== null}
            >
              {pending === "dev" ? t.auth.opening : t.auth.devSubmit}
            </button>
          </form>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <p className="auth-offline-note">{t.common.offlineNote}</p>
      </section>
    </div>
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={<SignInLoading />}>
      <SignInView />
    </Suspense>
  );
}
