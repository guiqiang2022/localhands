import { ZodError } from "zod";

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly field?: string;

  constructor(code: string, status = 400, field?: string) {
    super(code);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.field = field;
  }
}

export function jsonError(error: unknown): Response {
  if (error instanceof ApiError) {
    return Response.json(
      {
        error: {
          code: error.code,
          ...(error.field ? { field: error.field } : {}),
        },
      },
      { status: error.status },
    );
  }

  if (error instanceof ZodError) {
    const field = error.issues[0]?.path.join(".");
    return Response.json(
      {
        error: {
          code: "INVALID_INPUT",
          ...(field ? { field } : {}),
        },
      },
      { status: 400 },
    );
  }

  console.error("Unhandled API error", error);
  return Response.json(
    { error: { code: "INTERNAL_ERROR" } },
    { status: 500 },
  );
}

export async function parseJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError("INVALID_INPUT", 400);
  }
}
