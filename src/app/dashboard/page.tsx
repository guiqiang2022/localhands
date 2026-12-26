import { DashboardClient } from "./dashboard-client";

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  return (
    <DashboardClient
      initialView={one(query.view) === "provider" ? "provider" : "booker"}
      appBaseUrl={process.env.APP_BASE_URL ?? "http://localhost:3000"}
    />
  );
}
