import Link from "next/link";
import { getServerLocale } from "@/lib/i18n/server";
import { getMessages } from "@/messages";

export default async function NotFoundPage() {
  const locale = await getServerLocale();
  const t = getMessages(locale);
  return (
    <div className="shell not-found">
      <p className="not-found-code" aria-hidden="true">
        404
      </p>
      <h1>{t.notFound.title}</h1>
      <p>{t.notFound.body}</p>
      <Link href="/" className="btn btn-primary">
        {t.notFound.cta}
      </Link>
    </div>
  );
}
