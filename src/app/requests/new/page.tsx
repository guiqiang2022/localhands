import { QuoteRequestForm } from "@/components/quote-request-form";

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function NewQuoteRequestPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <QuoteRequestForm
      initialAddress={one(params.address).trim()}
      initialTitle={one(params.q).trim()}
    />
  );
}
