import { ProviderOnboardingClient } from "./onboarding-client";

export const dynamic = "force-dynamic";

export default function ProviderOnboardingPage() {
  return (
    <ProviderOnboardingClient
      appBaseUrl={process.env.APP_BASE_URL ?? "http://localhost:3000"}
    />
  );
}
