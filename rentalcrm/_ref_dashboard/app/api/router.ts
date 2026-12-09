import { createRouter, publicQuery } from "./middleware";
import { crmRouter } from "./crmRouter";

export const appRouter = createRouter({
  ping: publicQuery.query(() => ({ ok: true, ts: Date.now() })),
  crm: crmRouter,
});

export type AppRouter = typeof appRouter;
