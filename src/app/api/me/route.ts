import { z } from "zod";
import { LOCALES } from "@/lib/domain/types";
import { requireUser } from "@/lib/server/auth";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { jsonError, parseJson } from "@/lib/server/http";
import {
  ensureUser,
  updateUserLocale,
} from "@/lib/server/users";

const patchMeSchema = z
  .object({
    locale: z.enum(LOCALES),
  })
  .strict();

export async function GET(request: Request) {
  try {
    const actor = await requireUser(request);
    const user = await ensureUser(actor);
    const provider = await getAdminDb()
      .collection("providers")
      .doc(actor.uid)
      .get();
    return Response.json({ user, isProvider: provider.exists });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireUser(request);
    const input = patchMeSchema.parse(await parseJson(request));
    await ensureUser(actor);
    const user = await updateUserLocale(actor.uid, input.locale);
    return Response.json({ user });
  } catch (error) {
    return jsonError(error);
  }
}
