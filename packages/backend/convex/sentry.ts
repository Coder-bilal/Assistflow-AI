"use node";

import * as Sentry from "@sentry/node";

let initialized = false;

/**
 * Ensures Sentry Node SDK is initialized once per Node action isolate.
 */
export function ensureSentryInitialized(): boolean {
  if (initialized) {
    return true;
  }

  const dsn = process.env.SENTRY_DSN;
  if (!dsn) {
    return false;
  }

  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? "development",
    tracesSampleRate: 1.0,
  });

  initialized = true;
  return true;
}

export interface SentryErrorContext {
  functionName?: string;
  functionType?: "action" | "mutation" | "query";
  userId?: string;
  orgId?: string;
}

/**
 * Captures an exception in Sentry from a `"use node"` Convex action and flushes
 * before the isolate terminates.
 */
export async function captureNodeException(
  error: unknown,
  context?: SentryErrorContext,
): Promise<void> {
  if (!ensureSentryInitialized()) {
    return;
  }

  Sentry.withScope((scope) => {
    if (context?.functionName) {
      scope.setTag("convex.function", context.functionName);
    }
    if (context?.functionType) {
      scope.setTag("convex.type", context.functionType);
    }
    if (context?.userId) {
      scope.setUser({ id: context.userId });
    }
    if (context?.orgId) {
      scope.setTag("clerk.orgId", context.orgId);
    }

    Sentry.captureException(error);
  });

  await Sentry.flush(2000);
}
