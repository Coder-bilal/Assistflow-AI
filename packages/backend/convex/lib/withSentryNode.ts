"use node";

import type { RegisteredAction } from "convex/server";
import type { ObjectType, PropertyValidators } from "convex/values";
import { action, type ActionCtx } from "../_generated/server";
import { captureNodeException } from "../sentry";

async function extractAuthContext(
  ctx: Pick<ActionCtx, "auth">,
): Promise<{ userId?: string; orgId?: string }> {
  try {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return {};
    }
    return {
      userId: identity.subject,
      orgId: typeof identity.orgId === "string" ? identity.orgId : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * Wraps a `"use node"` Convex `action` with automatic `@sentry/node` exception
 * capture, Clerk user/org context, and `Sentry.flush(2000)` before rethrowing.
 */
export function actionWithSentry<
  ArgsValidator extends PropertyValidators,
  Output,
>(
  functionName: string,
  config: {
    args: ArgsValidator;
    handler: (
      ctx: ActionCtx,
      args: ObjectType<ArgsValidator>,
    ) => Promise<Output>;
  },
): RegisteredAction<"public", ObjectType<ArgsValidator>, Promise<Output>> {
  return action({
    args: config.args,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    handler: (async (ctx: ActionCtx, args: ObjectType<ArgsValidator>) => {
      try {
        return await config.handler(ctx, args);
      } catch (error) {
        const auth = await extractAuthContext(ctx);
        await captureNodeException(error, {
          functionName,
          functionType: "action",
          ...auth,
        });
        throw error;
      }
    }) as any,
  }) as RegisteredAction<"public", ObjectType<ArgsValidator>, Promise<Output>>;
}
