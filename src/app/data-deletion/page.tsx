import { LegalDocument } from "@/components/legal-document";
import { getServerLocale } from "@/lib/i18n/server";
import { getMessages } from "@/messages";

export default async function DataDeletionPage() {
  const locale = await getServerLocale();
  const t = getMessages(locale);
  return (
    <LegalDocument
      {...t.dataDeletion}
      secondaryHref="/privacy"
    />
  );
}
