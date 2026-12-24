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
  home: {
    kicker: "Neighbourhood help, close to home",
    title: "Ask the block.",
    lead: "Local people, real skills, fair prices. Find a neighbour who can help, then choose a morning or afternoon that works.",
    searchTitle: "Find help nearby",
    decorativeLabel: "Your neighbourhood, within reach",
    chipOne: "Home cleaning",
    chipTwo: "Handyman",
    chipThree: "Gardening",
    howKicker: "How LocalHands works",
    howTitle: "From “can anyone help?” to a time on the calendar.",
    stepOneTitle: "Say where you are",
    stepOneBody:
      "Enter a postal code or home address, choose how far to look, and add a few words about what you need.",
    stepTwoTitle: "Meet a nearby neighbour",
    stepTwoBody:
      "Compare the service, price, rating, and straight-line distance. Results are closest first.",
    stepThreeTitle: "Book a morning or afternoon",
    stepThreeBody:
      "Your slot is held the moment you book. Your provider confirms an arrival time, and you pay them offline.",
    providerTitle: "Good with your hands?",
    providerBody:
      "Set your skills, price, radius, and the days that work for you. Your next neighbour is already close by.",
    providerCta: "Offer your skills",
  },
  search: {
    kicker: "Nearby services",
    title: "What can a neighbour help with?",
    subtitle:
      "Search by address, choose how far to look, then add a service keyword.",
    formLabel: "Search nearby services",
    addressLabel: "Postal code or home address",
    addressHelp:
      "Used only to estimate straight-line distance. We never show a provider's exact address.",
    addressPlaceholder: "M5V 2T6 or 123 King St W, Toronto, ON",
    radiusLabel: "Search within",
    kmValue: "{km} km",
    keywordLabel: "Service keyword",
    keywordPlaceholder: "e.g. cleaning, gardening",
    keywordHelp: "Optional. Try a service, skill, or type of help.",
    submit: "Search nearby",
    resultsTitle: "Closest help first",
    resultsCount: "{count} services within your search",
    resultsCountOne: "1 service within your search",
    originLabel: "Distances measured from {address}",
    noQueryTitle: "Start with your address",
    noQueryBody:
      "Enter a postal code or home address above, choose a distance, and add a keyword if you like.",
    demoHint:
      "Local demo addresses: M5V 2T6, 123 King St W, Toronto, ON, or 456 Queen St W, Toronto, ON.",
    emptyTitle: "No matches within that range yet.",
    emptyBody:
      "Try a wider distance, a different keyword, or another nearby postal code.",
    emptyCta: "Offer your skills",
    errorTitle: "We couldn't read that search.",
    addressMissing: "Enter a postal code or home address.",
    addressNotFound:
      "We couldn't find that address. Check the spelling or try a nearby postal code.",
    radiusInvalid: "Choose a distance between 1 and 100 km.",
    searchError: "Search couldn't finish. Please try again.",
    resultListLabel: "Services sorted by distance, closest first",
    cardPhotoAlt: "Work sample from {name}",
    ratingSummary: "Rated {rating} out of 5 from {count} reviews",
    ratingSummaryOne: "Rated {rating} out of 5 from 1 review",
    noReviews: "No reviews yet",
    viewDetails: "View service and calendar",
  },
};

export type Messages = typeof en;
