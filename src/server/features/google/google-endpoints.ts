import { getOptionalEnvValue } from "@/server/lib/runtime-env";

/**
 * Optional reverse-proxy prefix for Google API traffic, e.g.
 * `http://127.0.0.1:8799`. When set, a Google URL is rewritten to
 * `<prefix>/<host><path>` so a local proxy can forward it to Google.
 *
 * Needed where the host can only reach Google through an HTTP proxy: the
 * Cloudflare Workers runtime ignores HTTPS_PROXY, so its own fetch cannot
 * reach Google directly.
 */
export async function getGoogleApiProxyBase(): Promise<string | undefined> {
  const value = (await getOptionalEnvValue("GOOGLE_API_PROXY_BASE"))?.trim();
  return value ? value.replace(/\/+$/, "") : undefined;
}

/** Builds a Google URL, routed through the proxy base when one is configured. */
export async function googleApiUrl(
  host: string,
  path: string,
): Promise<string> {
  const base = await getGoogleApiProxyBase();
  if (!base) return `https://${host}${path}`;
  return `${base}/${host}${path}`;
}
