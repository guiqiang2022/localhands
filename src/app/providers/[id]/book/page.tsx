import { BookingPageClient } from "./booking-page-client";

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  return (
    <BookingPageClient
      providerId={id}
      serviceId={(one(query.serviceId) ?? "").trim()}
      date={one(query.date) ?? ""}
      period={one(query.period) ?? ""}
      origin={(one(query.origin) ?? "").trim()}
    />
  );
}
