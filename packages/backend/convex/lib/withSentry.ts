import type {
  RegisteredAction,
  RegisteredMutation,
  RegisteredQuery,
} from "convex/server";
import type { ObjectType, PropertyValidators } from "convex/values";
import {
  action,
  mutation,
  query,
  type ActionCtx,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { captureNodeException } from "../sentry";

async function extractAuthContext(
  ctx: Pick<QueryCtx | MutationCtx | ActionCtx, "auth">,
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
 * Wraps a Convex `query` with structured error logging and auth context.
 * Note: Convex V8 queries cannot perform network I/O; uncaught errors are
 * enriched and rethrown so the frontend Sentry SDK captures them.
 */
export function queryWithSentry<
  ArgsValidator extends PropertyValidators,
  Output,
>(
  functionName: string,
  config: {
    args: ArgsValidator;
    handler: (
      ctx: QueryCtx,
      args: ObjectType<ArgsValidator>,
    ) => Promise<Output>;
  },
): RegisteredQuery<"public", ObjectType<ArgsValidator>, Promise<Output>> {
  return query({
    args: config.args,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    handler: (async (ctx: QueryCtx, args: ObjectType<ArgsValidator>) => {
      try {
        return await config.handler(ctx, args);
      } catch (error) {
        const auth = await extractAuthContext(ctx);
        console.error(`[Convex Query Error] ${functionName}`, {
          ...auth,
          error: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    }) as any,
  }) as RegisteredQuery<"public", ObjectType<ArgsValidator>, Promise<Output>>;
}

/**
 * Wraps a Convex `mutation` with structured error logging and auth context.
 * Note: Convex V8 mutations roll back scheduled actions on throw, so errors
 * are enriched, logged, and rethrown for client-side Sentry capture.
 */
export function mutationWithSentry<
  ArgsValidator extends PropertyValidators,
  Output,
>(
  functionName: string,
  config: {
    args: ArgsValidator;
    handler: (
      ctx: MutationCtx,
      args: ObjectType<ArgsValidator>,
    ) => Promise<Output>;
  },
): RegisteredMutation<"public", ObjectType<ArgsValidator>, Promise<Output>> {
  return mutation({
    args: config.args,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    handler: (async (ctx: MutationCtx, args: ObjectType<ArgsValidator>) => {
      try {
        return await config.handler(ctx, args);
      } catch (error) {
        const auth = await extractAuthContext(ctx);
        console.error(`[Convex Mutation Error] ${functionName}`, {
          ...auth,
          error: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    }) as any,
  }) as RegisteredMutation<"public", ObjectType<ArgsValidator>, Promise<Output>>;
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
