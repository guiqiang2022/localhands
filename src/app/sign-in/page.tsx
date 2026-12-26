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
import { safeNextPath } from "@/lib/safe-next";
import type { Messages } from "@/messages";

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

function FacebookMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="12" fill="#1877F2" />
      <path
        fill="#fff"
        d="M16.67 15.47 17.2 12h-3.3V9.75c0-.95.46-1.87 1.93-1.87h1.5V4.76s-1.36-.23-2.65-.23c-2.7 0-4.47 1.64-4.47 4.61V12H7.13v3.47h3.08v8.38a12.2 12.2 0 0 0 3.74 0v-8.38h2.72Z"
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

function emailErrorMessage(code: string, signUp: boolean, t: Messages): string {
  if (
    code === "auth/invalid-credential" ||
    code === "auth/wrong-password" ||
    code === "auth/user-not-found"
  ) {
    return t.auth.invalidCredentials;
  }
  if (code === "auth/invalid-email") return t.auth.invalidEmail;
  if (signUp && code === "auth/email-already-in-use") return t.auth.emailInUse;
  if (signUp && code === "auth/weak-password") return t.auth.weakPassword;
  if (code === "auth/too-many-requests") return t.auth.tooManyAttempts;
  if (
    code === "auth/operation-not-allowed" ||
    code === "auth/configuration-not-found"
  ) {
    return t.auth.providerNotEnabled;
  }
  return t.auth.emailError;
}

function SignInView() {
  const { t } = useI18n();
  const {
    user,
    loading,
    signInWithGoogle,
    signInWithFacebook,
    signInWithEmail,
    signUpWithEmail,
    signInAnonymously,
  } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"));

  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const facebookLoginEnabled =
    process.env.NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED === "1";

  useEffect(() => {
    if (!loading && user && !user.isAnonymous && pending !== "signup") {
      router.replace(next);
    }
  }, [loading, user, next, router, pending]);

  async function run(kind: string, action: () => Promise<void>) {
    setError(null);
    setPending(kind);
    try {
      await action();
      if (kind === "anonymous") router.replace(next);
    } catch (caught) {
      const code = (caught as { code?: string } | undefined)?.code ?? "";
      if (
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request"
      ) {
        setError(null);
      } else if (kind === "signin" || kind === "signup") {
        setError(emailErrorMessage(code, kind === "signup", t));
      } else if (
        code === "auth/operation-not-allowed" ||
        code === "auth/configuration-not-found"
      ) {
        setError(t.auth.providerNotEnabled);
      } else if (kind === "anonymous") {
        setError(t.auth.anonymousError);
      } else {
        setError(t.auth.error);
      }
    } finally {
      setPending(null);
    }
  }

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(mode, () =>
      mode === "signup"
        ? signUpWithEmail(email.trim(), password)
        : signInWithEmail(email.trim(), password),
    );
  }

  if (
    loading ||
    (user && !user.isAnonymous && !error && pending !== "signup")
  ) {
    return (
      <div className="shell auth-shell">
        <p role="status">{loading ? t.common.loading : t.auth.redirecting}</p>
      </div>
    );
  }

  const signingUp = mode === "signup";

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
        <p className="auth-lead">
          {facebookLoginEnabled ? t.auth.introWithFacebook : t.auth.intro}
        </p>
        {user?.isAnonymous && (
          <section className="auth-relogin-panel" role="status">
            <h2>{t.auth.reloginTitle}</h2>
            <p>{t.auth.reloginBody}</p>
          </section>
        )}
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
          {facebookLoginEnabled && (
            <button
              type="button"
              className="auth-provider-button"
              onClick={() => void run("facebook", signInWithFacebook)}
              disabled={pending !== null}
            >
              <FacebookMark />
              <span>
                {pending === "facebook" ? t.auth.opening : t.auth.facebook}
              </span>
            </button>
          )}
        </div>
        <div className="auth-divider" role="separator" aria-label={t.auth.or}>
          <span>{t.auth.or}</span>
        </div>
        <div className="auth-email-block">
          <h2>{signingUp ? t.auth.signUpTitle : t.auth.emailTitle}</h2>
          <p>{signingUp ? t.auth.signUpIntro : t.auth.emailIntro}</p>
          <form className="auth-email-form" onSubmit={handleEmailSubmit}>
            <div className="field">
              <label className="label" htmlFor="auth-email">
                {t.auth.email}
              </label>
              <input
                className="input"
                id="auth-email"
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError(null);
                }}
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="auth-password">
                {t.auth.password}
              </label>
              <div className="password-row">
                <input
                  className="input"
                  id="auth-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={signingUp ? "new-password" : "current-password"}
                  minLength={signingUp ? 6 : undefined}
                  required
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError(null);
                  }}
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
              {pending === mode
                ? t.auth.opening
                : signingUp
                  ? t.auth.signUpSubmit
                  : t.auth.emailSubmit}
            </button>
          </form>
          <button
            type="button"
            className="link-button auth-mode-switch"
            disabled={pending !== null}
            onClick={() => {
              setMode((current) => (current === "signup" ? "signin" : "signup"));
              setError(null);
            }}
          >
            {signingUp ? t.auth.toSignIn : t.auth.toSignUp}
          </button>
        </div>
        {!user?.isAnonymous && (
          <>
            <div
              className="auth-divider"
              role="separator"
              aria-label={t.auth.or}
            >
              <span>{t.auth.or}</span>
            </div>
            <button
              type="button"
              className="btn btn-secondary auth-guest-button"
              onClick={() => void run("anonymous", signInAnonymously)}
              disabled={pending !== null}
            >
              {pending === "anonymous" ? t.auth.opening : t.auth.anonymous}
            </button>
            <p className="auth-anonymous-hint">{t.auth.anonymousHint}</p>
          </>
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
