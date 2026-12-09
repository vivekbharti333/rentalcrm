import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const createRouter = t.router;

// Map app-error objects (contracts/errors.ts) onto real TRPErrors so clients
// see the correct code (UNAUTHORIZED, FORBIDDEN…) instead of INTERNAL_SERVER_ERROR.
const STATUS_TO_CODE = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  500: "INTERNAL_SERVER_ERROR",
} as const;

const normalizeErrors = t.middleware(async ({ next }) => {
  const result = await next();
  if (!result.ok) {
    // tRPC wraps non-TRPCError throws as INTERNAL_SERVER_ERROR with the
    // original object in .cause — unwrap app-errors into proper codes.
    const cause: unknown = (result.error as { cause?: unknown }).cause ?? result.error;
    if (typeof cause === "object" && cause !== null && (cause as { tag?: string }).tag === "app_error") {
      const { status, message } = cause as { status: number; message: string };
      const code = STATUS_TO_CODE[status as keyof typeof STATUS_TO_CODE] ?? "INTERNAL_SERVER_ERROR";
      throw new TRPCError({ code, message });
    }
  }
  return result;
});

export const publicQuery = t.procedure.use(normalizeErrors);
