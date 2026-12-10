import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { waitUntil } from "cloudflare:workers";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { gscConnections } from "@/db/gsc.schema";
import { ProjectService } from "@/server/features/projects/services/ProjectService";
import {
  hasLocationForLanguage,
  marketPairMessage,
  projectDomainField,
  projectLanguageCodeField,
  projectLocationCodeField,
  projectNameField,
} from "@/types/schemas/projects";
import { GscService } from "@/server/features/gsc/services/GscService";
import { hasSelfHostedGoogleOAuthConfig } from "@/server/features/google/oauth-config";
import {
  createSelfHostedGoogleAuthorizationUrl,
  GSC_INTEGRATION,
} from "@/server/features/google/selfHostedOAuth";
import { captureServerEvent } from "@/server/lib/posthog";
import { getPublicOrigin } from "@/server/mcp/public-origin";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import {
  requireAuthenticatedContext,
  requireProjectContext,
} from "@/serverFunctions/middleware";

const projectScopedSchema = z.object({ projectId: z.string().min(1) });
const setSiteSchema = projectScopedSchema.extend({
  accountId: z.string().min(1),
  siteUrl: z.string().min(1),
});
const startSelfHostedLinkSchema = z.object({
  callbackURL: z.string().min(1),
});

// Account-level grant check (no project needed) for surfaces like onboarding
// where the user hasn't picked a project yet. The OAuth grant is per-account;
// binding a property to a project happens later in Integrations.

// "Add a site" flow: create the project and bind the picked Search Console
// property in one call, so adding a second domain is a single step.
const addSiteSchema = z
  .object({
    name: projectNameField,
    domain: projectDomainField,
    locationCode: projectLocationCodeField,
    languageCode: projectLanguageCodeField,
    accountId: z.string().min(1),
    siteUrl: z.string().min(1),
  })
  .refine(hasLocationForLanguage, marketPairMessage);
export const getGscGrantStatus = createServerFn({ method: "GET" })
  .middleware(requireAuthenticatedContext)
  .handler(async ({ context }) => {
    return { connected: await GscService.userHasGrant(context.userId) };
  });

/**
 * Whether the Google grant behind the connections can still authorize API
 * calls. A revoked grant leaves the connection rows intact, so the UI would
 * otherwise keep claiming "connected" while every read fails.
 */
export const getGscAuthorizationHealth = createServerFn({ method: "GET" })
  .middleware(requireAuthenticatedContext)
  .handler(async ({ context }) => {
    const hasGrant = await GscService.userHasGrant(context.userId);
    if (!hasGrant) {
      return { hasGrant: false, valid: false, reason: null };
    }
    const health = await GscService.checkGrantHealth(context.userId);
    return {
      hasGrant: true,
      valid: health.valid,
      reason: health.reason ?? null,
    };
  });


// Every property the connected Google accounts expose, plus the ones already
// bound to a project in this organization. Project-independent so the
// "add a site" flow can list sites before a project exists.
export const listMyGscSites = createServerFn({ method: "GET" })
  .middleware(requireAuthenticatedContext)
  .handler(async ({ context }) => {
    const [siteList, bound] = await Promise.all([
      GscService.listSitesForUserWithGrantStatus(context.userId),
      db
        .select({
          siteUrl: gscConnections.siteUrl,
          projectId: gscConnections.projectId,
        })
        .from(gscConnections)
        .where(eq(gscConnections.organizationId, context.organizationId)),
    ]);
    const boundBySite = new Map(
      bound.map((row) => [row.siteUrl, row.projectId]),
    );
    return {
      accounts: siteList.accounts.map((grant) => ({
        accountId: grant.accountId,
        email: grant.email,
        requiresReconnect: grant.requiresReconnect,
        sites: grant.sites.map((site) => ({
          siteUrl: site.siteUrl,
          selectable: site.permissionLevel !== "siteUnverifiedUser",
          boundProjectId: boundBySite.get(site.siteUrl) ?? null,
        })),
      })),
    };
  });

// Creates a project and binds the chosen Search Console property to it in
// one round trip, so monitoring a second domain is a single UI action.
export const createProjectWithGscSite = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(addSiteSchema)
  .handler(async ({ data, context }) => {
    const project = await ProjectService.createProject(context.organizationId, {
      name: data.name,
      domain: data.domain,
      locationCode: data.locationCode,
      languageCode: data.languageCode,
    });
    const connection = await GscService.setSite({
      projectId: project.id,
      organizationId: context.organizationId,
      accountId: data.accountId,
      siteUrl: data.siteUrl,
      userId: context.userId,
    });
    waitUntil(
      captureServerEvent({
        distinctId: context.userId,
        event: "gsc:property_select",
        organizationId: context.organizationId,
        properties: { project_id: project.id, site_url: connection.siteUrl },
      }),
    );
    return { project, siteUrl: connection.siteUrl };
  });
export const getGscConnection = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectScopedSchema)
  .handler(async ({ context }) => {
    const [connection, currentUserHasGrant, hosted, gscConfigured] =
      await Promise.all([
        GscService.getConnection(context.projectId),
        GscService.userHasGrant(context.userId),
        isHostedServerAuthMode(),
        hasSelfHostedGoogleOAuthConfig(),
      ]);
    return {
      connected: Boolean(connection),
      currentUserHasGrant,
      googleOAuthConfigured: hosted || gscConfigured,
      siteUrl: connection?.siteUrl ?? null,
      connectedByEmail: connection?.connectedAccountEmail ?? null,
      connectedAt: connection?.createdAt ?? null,
    };
  });

export const listGscSites = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectScopedSchema)
  .handler(async ({ context }) => {
    const [siteList, connection] = await Promise.all([
      GscService.listSitesForUserWithGrantStatus(context.userId),
      GscService.getConnection(context.projectId),
    ]);
    let legacySelectionMatched = false;
    return {
      accounts: siteList.accounts.map((grant) => ({
        accountId: grant.accountId,
        email: grant.email,
        requiresReconnect: grant.requiresReconnect,
        sites: grant.sites.map((site) => {
          const isSelected = connection?.gscAccountId
            ? connection.gscAccountId === grant.accountId &&
              connection.siteUrl === site.siteUrl
            : !legacySelectionMatched && connection?.siteUrl === site.siteUrl;
          if (!connection?.gscAccountId && isSelected) {
            legacySelectionMatched = true;
          }
          return {
            siteUrl: site.siteUrl,
            permissionLevel: site.permissionLevel,
            selectable: site.permissionLevel !== "siteUnverifiedUser",
            isSelected,
          };
        }),
      })),
    };
  });

export const setGscSite = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(setSiteSchema)
  .handler(async ({ data, context }) => {
    const connection = await GscService.setSite({
      projectId: context.projectId,
      organizationId: context.organizationId,
      accountId: data.accountId,
      siteUrl: data.siteUrl,
      userId: context.userId,
    });
    waitUntil(
      captureServerEvent({
        distinctId: context.userId,
        event: "gsc:property_select",
        organizationId: context.organizationId,
        properties: { project_id: context.projectId, site_url: data.siteUrl },
      }),
    );
    return { connected: true as const, siteUrl: connection.siteUrl };
  });

export const disconnectGsc = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectScopedSchema)
  .handler(async ({ context }) => {
    await GscService.disconnect({
      projectId: context.projectId,
      userId: context.userId,
    });
    waitUntil(
      captureServerEvent({
        distinctId: context.userId,
        event: "gsc:disconnect",
        organizationId: context.organizationId,
        properties: { project_id: context.projectId },
      }),
    );
    return { connected: false as const };
  });

export const startSelfHostedGscLink = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(startSelfHostedLinkSchema)
  .handler(async ({ data, context }) => {
    const publicOrigin = getPublicOrigin(getRequest());
    const url = await createSelfHostedGoogleAuthorizationUrl({
      integration: GSC_INTEGRATION,
      user: {
        userId: context.userId,
        userEmail: context.userEmail,
      },
      callbackURL: data.callbackURL,
      publicOrigin,
    });

    return { url };
  });



