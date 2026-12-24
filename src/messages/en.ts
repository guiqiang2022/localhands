export const en = {
  meta: {
    title: "LocalHands — neighbourhood skills, booked simply",
    description:
      "Find neighbourhood help nearby, choose a morning or afternoon, and pay offline.",
  },
  nav: {
    primary: "Primary",
    home: "LocalHands home",
    findHelp: "Find help",
    offer: "Offer your skills",
    bookings: "Bookings",
    signIn: "Sign in",
    signOut: "Sign out",
    signedInAs: "Signed in as",
  },
  language: {
    label: "Language",
    switchToChinese: "Switch to Chinese",
    switchToEnglish: "Switch to English",
  },
  common: {
    loading: "Loading…",
    error: "Something went wrong. Please try again.",
    retry: "Try again",
    required: "Required",
    optional: "Optional",
    skipToContent: "Skip to main content",
    offlineNote:
      "LocalHands never handles payments. Pay your provider offline.",
  },
  footer: {
    note: "Neighbourhood skills, booked simply. LocalHands only connects neighbours; payment happens offline.",
  },
  auth: {
    title: "Sign in to LocalHands",
    intro:
      "Use your Google or Apple account to book help or offer your skills.",
    google: "Continue with Google",
    apple: "Continue with Apple",
    opening: "Signing you in…",
    error: "We couldn't sign you in. Please try again.",
    providerNotEnabled:
      "This sign-in method isn't available yet. Try the other option.",
    redirecting: "You're signed in. Taking you back…",
    devTitle: "Local test sign in",
    devIntro: "Only shown when the Firebase Auth emulator is enabled.",
    email: "Email",
    password: "Password",
    devSubmit: "Sign in for local testing",
    devError: "Could not sign in with that test account.",
    showPassword: "Show password",
    hidePassword: "Hide password",
    or: "or",
    introTitle: "Ask the block.",
    introCopy:
      "Neighbourhood skills, booked simply. Pick a day, choose a morning or afternoon, and meet your neighbour.",
  },
};

export type Messages = typeof en;
