import { LegalDocument } from "@/components/legal-document";
import { getServerLocale } from "@/lib/i18n/server";
import { getMessages } from "@/messages";

export default async function PrivacyPage() {
  const locale = await getServerLocale();
  const t = getMessages(locale);
  return (
    <LegalDocument
      {...t.privacy}
      secondaryHref="/data-deletion"
    />
  );
}
