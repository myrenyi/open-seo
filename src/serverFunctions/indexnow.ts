import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { IndexNowService } from "@/server/features/indexnow/services/IndexNowService";
import { requireProjectContext } from "@/serverFunctions/middleware";

const siteIdSchema = z.object({
  projectId: z.string().uuid(),
  siteId: z.string().uuid(),
});

export const getIndexNowSites = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(z.object({ projectId: z.string().uuid() }))
  .handler(async ({ context }) => IndexNowService.getSites(context.projectId));

export const addIndexNowSite = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(
    z.object({
      projectId: z.string().uuid(),
      host: z.string().min(1).max(253),
      key: z.string().max(128).nullish(),
      sitemapUrl: z.string().max(500).nullish(),
      scheduleInterval: z.enum(["manual", "hourly", "daily", "weekly"]).optional(),
      target: z.enum(["all", "bing"]).optional(),
    }),
  )
  .handler(async ({ data, context }) =>
    IndexNowService.addSite({
      projectId: context.projectId,
      host: data.host,
      key: data.key ?? null,
      sitemapUrl: data.sitemapUrl ?? null,
      scheduleInterval: data.scheduleInterval,
      target: data.target,
    }),
  );

export const updateIndexNowSite = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(
    siteIdSchema.extend({
      key: z.string().max(128).nullish(),
      sitemapUrl: z.string().max(500).nullish(),
      scheduleInterval: z.enum(["manual", "hourly", "daily", "weekly"]).optional(),
      target: z.enum(["all", "bing"]).optional(),
      isActive: z.boolean().optional(),
    }),
  )
  .handler(async ({ data, context }) =>
    IndexNowService.updateSite({
      projectId: context.projectId,
      siteId: data.siteId,
      key: data.key,
      sitemapUrl: data.sitemapUrl,
      scheduleInterval: data.scheduleInterval,
      target: data.target,
      isActive: data.isActive,
    }),
  );

export const deleteIndexNowSite = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(siteIdSchema)
  .handler(async ({ data, context }) => {
    await IndexNowService.removeSite(context.projectId, data.siteId);
    return { success: true };
  });

export const generateIndexNowKey = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(z.object({ projectId: z.string().uuid() }))
  .handler(async () => ({ key: IndexNowService.generateKey() }));

export const verifyIndexNowKey = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(siteIdSchema)
  .handler(async ({ data, context }) =>
    IndexNowService.verifyKey(context.projectId, data.siteId),
  );

export const runIndexNowPush = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(siteIdSchema.extend({ mode: z.enum(["incremental", "full"]) }))
  .handler(async ({ data, context }) =>
    IndexNowService.runPush({
      projectId: context.projectId,
      siteId: data.siteId,
      mode: data.mode,
    }),
  );

export const getIndexNowHistory = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(siteIdSchema)
  .handler(async ({ data, context }) =>
    IndexNowService.getHistory(context.projectId, data.siteId),
  );
