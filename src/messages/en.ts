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
    morning: "Morning",
    afternoon: "Afternoon",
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
  providerDetail: {
    backToSearch: "Back to search",
    serviceRadius: "Serves neighbours within {km} km",
    distanceFromSearch: "{distance} from the address you searched",
    workSampleAlt: "Work sample from {name}",
    aboutTitle: "About this service",
    chooseTitle: "Choose a day and time",
    chooseIntro:
      "Available dates show morning and afternoon options. Your slot is held the moment you submit your request.",
    calendarLoadError: "We couldn't load the calendar. Please try again.",
    reviewsTitle: "What neighbours say",
    reviewsEmpty: "No reviews yet. This provider is just getting started.",
    reviewPhotoAlt: "Photo from {name}'s review",
    offlineNote:
      "LocalHands doesn't handle payment. You settle the service fee with {name} offline.",
  },
  calendar: {
    loading: "Loading the calendar…",
    previousMonth: "Previous month",
    nextMonth: "Next month",
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    periodButtonLabel: "Choose {date}, {period}",
    periodBookedLabel: "{date}, {period} is already booked",
    booked: "Booked",
    monthEmpty: "No open times are left in this month. Try the next month.",
    selectedLabel: "Selected slot",
    selectedEmpty: "Pick an available date, then choose morning or afternoon.",
    continue: "Continue to booking",
  },
  booking: {
    pageTitle: "Request this booking",
    backToProvider: "Back to provider",
    summaryTitle: "Your selected slot",
    signInTitle: "Sign in to request this slot",
    signInBody:
      "Your choice is still here. Sign in, then finish your request.",
    signInCta: "Sign in to continue",
    formTitle: "Your contact details",
    formIntro:
      "We only share these details with the provider for this booking.",
    name: "Your name",
    email: "Email for confirmation",
    phone: "Phone number",
    address: "Service address",
    addressHelp:
      "Tell us where the service should happen. It starts from your search address.",
    doorNumber: "House or unit number",
    doorNumberHelp: "Include an apartment, suite, or unit if it applies.",
    note: "Note for your provider",
    noteHelp: "Optional. Anything they should know before arriving.",
    submit: "Request this booking",
    submitting: "Sending request…",
    priceLabel: "Quoted price",
    offlineNote:
      "No payment is taken here. You pay the provider offline after the service.",
    successTitle: "Request sent. Your slot is held.",
    successBody: "{provider} will confirm an arrival time by email.",
    successReference: "Booking reference: {id}",
    viewBookings: "View my bookings",
    invalidSlotTitle: "This booking link is incomplete.",
    invalidSlotBody:
      "Go back to the provider's calendar and choose an available date and morning or afternoon.",
    loadErrorTitle: "We couldn't load this provider.",
    errors: {
      slotTaken:
        "That slot was just booked by someone else. Go back and choose another time.",
      bookerBusy:
        "You already have a booking at that date and time. Choose a different slot.",
      slotUnavailable:
        "That time is no longer available. Go back and choose another slot.",
      outsideArea:
        "That service address is outside this provider's service area.",
      addressNotFound:
        "We couldn't find that service address. Check it and try again.",
      invalid: "Check the highlighted details and try again.",
      auth: "Please sign in again to finish your booking.",
      generic: "We couldn't send your request. Please try again.",
    },
  },
  providerForm: {
    pageTitle: "Offer your skills",
    pageEditTitle: "Edit your service profile",
    pageIntro:
      "Tell neighbours what you do, where you'll go, and when you're available. You can edit this any time.",
    editIntro:
      "Update your service, service area, availability, or work photo.",
    signInTitle: "Sign in to offer your skills",
    signInBody:
      "Use your Google or Apple account. You'll come right back to this form.",
    signInCta: "Sign in to continue",
    loading: "Loading your service profile…",
    loadError: "We couldn't load your service profile. Please try again.",
    sectionService: "Your service",
    sectionServiceHint: "Choose a common service type, or describe your own.",
    displayName: "Name neighbours will see",
    contactEmail: "Contact email for booking requests",
    contactEmailHelp: "New booking requests are sent to this address.",
    category: "Service type",
    customCategory: "Your custom service type",
    customCategoryPlaceholder: "e.g. Bike repair",
    serviceTitle: "Service title",
    serviceTitlePlaceholder: "What should neighbours search for?",
    description: "Short description",
    descriptionHelp:
      "10–600 characters. Tell neighbours what you do and how you work.",
    price: "Price (CAD)",
    priceHelp:
      "Enter an amount in CAD, for example 55 or 55.50. You collect payment offline.",
    photo: "Work photo",
    photoHelp:
      "One JPEG, PNG, or WebP image, up to 5 MB. Show a real example of your work.",
    photoChange: "Replace photo",
    photoPreviewAlt: "Your work photo preview",
    photoRequired: "Add one work photo to publish your service.",
    sectionArea: "Where you work",
    address: "Your home base: postal code or address",
    addressHelp:
      "We use this only to measure distance. Your exact address is never shown publicly.",
    serviceRadius: "Service radius (km)",
    serviceRadiusHelp:
      "1–100 km. Bookers within this distance can find you.",
    sectionHours: "When you're available",
    hoursHint:
      "Bookers choose a morning (08:00–12:00) or afternoon (13:00–18:00) arrival time. If your day starts in the afternoon, only afternoon will be offered.",
    weekday: "Weekdays (Monday–Friday)",
    weekend: "Weekends (Saturday–Sunday)",
    available: "Available on these days",
    start: "Start time",
    end: "End time",
    save: "Publish your service",
    saveEdit: "Save changes",
    saving: "Saving…",
    savedTitle: "Your service profile is saved.",
    savedBody: "Neighbours can now find you within your radius.",
    viewListing: "View my listing",
    goToBookings: "Go to bookings",
    errors: {
      invalid: "Check the highlighted fields and try again.",
      price: "Enter a valid price, like 55 or 55.50.",
      radius: "Choose a whole number from 1 to 100 km.",
      timeRange: "The end time must be later than the start time.",
      photo: "Choose a JPEG, PNG, or WebP image under 5 MB.",
      photoRequired: "Add one work photo to publish your service.",
      addressNotFound:
        "We couldn't find that address. Try a full street address or a nearby postal code.",
      generic: "We couldn't save your profile. Please try again.",
    },
  },
  notFound: {
    title: "That page isn't here.",
    body: "It might have moved, or the link may be incomplete.",
    cta: "Back home",
  },
};

export type Messages = typeof en;
