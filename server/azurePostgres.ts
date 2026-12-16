/**
 * Opt-in Azure Database authentication for GuestFlow.
 * DB_AUTH_MODE unset or "password" keeps the existing connection string.
 * DB_AUTH_MODE=azure-identity uses the process managed identity and does not
 * read a database password. TLS verify-full is the default only for Azure
 * Database hostnames. Every other host keeps the previous SSL behavior.
 */

type TokenCache = { token: string; expiresOn: number; scope: string };

let tokenCache: TokenCache | null = null;
let credentialPromise: Promise<{ getToken: (scope: string) => Promise<{ token: string; expiresOnTimestamp: number } | null> }> | null = null;
let credentialKey = "";

export function isAzureDatabaseHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/\.$/, "");
  return normalized.endsWith(".postgres.database.usgovcloudapi.net")
    || normalized.endsWith(".postgres.database.windows.net");
}

export function resolveDbAuthMode(env: NodeJS.ProcessEnv = process.env): "password" | "azure-identity" {
  const raw = (env.DB_AUTH_MODE ?? "password").trim().toLowerCase();
  if (raw === "" || raw === "password") return "password";
  if (raw === "azure-identity") return "azure-identity";
  throw new Error('DB_AUTH_MODE must be "password" or "azure-identity"');
}

export function postgresTokenScope(host: string, env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.AZURE_POSTGRES_SCOPE?.trim();
  if (configured) return configured;
  if (host.toLowerCase().endsWith(".usgovcloudapi.net")) {
    return "https://ossrdbms-aad.database.usgovcloudapi.net/.default";
  }
  return "https://ossrdbms-aad.database.windows.net/.default";
}

export function postgresAuthorityHost(host: string, env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.AZURE_AUTHORITY_HOST?.trim();
  if (configured) return configured.replace(/\/$/, "");
  if (host.toLowerCase().endsWith(".usgovcloudapi.net")) return "https://login.microsoftonline.us";
  return "https://login.microsoftonline.com";
}

export async function acquirePostgresAccessToken(host: string, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const scope = postgresTokenScope(host, env);
  const authorityHost = postgresAuthorityHost(host, env);
  const now = Date.now();
  if (tokenCache && tokenCache.scope === scope && tokenCache.expiresOn - now > 5 * 60 * 1000) {
    return tokenCache.token;
  }
  if (!credentialPromise || credentialKey !== authorityHost) {
    credentialKey = authorityHost;
    credentialPromise = import("@azure/identity").then(({ DefaultAzureCredential }) => {
      return new DefaultAzureCredential({ authorityHost });
    });
  }
  const credential = await credentialPromise;
  const result = await credential.getToken(scope);
  if (!result?.token) {
    throw new Error("Azure identity did not return a PostgreSQL access token");
  }
  tokenCache = { token: result.token, expiresOn: result.expiresOnTimestamp, scope };
  return result.token;
}

/** SSL for the postgres.js client. Non-Azure hosts keep the existing rules. */
export function resolveAppSsl(
  host: string,
  sslmodeParam: string | null,
  isLocalHost: boolean,
  isSupabase: boolean,
): false | "require" | { rejectUnauthorized: boolean } {
  if (isSupabase) {
    if (sslmodeParam === "require") return "require";
    if (sslmodeParam === "disable") return false;
    return { rejectUnauthorized: true };
  }
  if (sslmodeParam === "disable") return false;
  if (sslmodeParam === "verify-full" || sslmodeParam === "verify-ca") return { rejectUnauthorized: true };
  if (sslmodeParam !== null) return "require";
  if (isAzureDatabaseHost(host)) return { rejectUnauthorized: true };
  if (isLocalHost) return false;
  return "require";
}

/** SSL for the node-postgres session pool. */
export function resolveSessionSsl(
  host: string,
  sslmodeParam: string | null,
  isLocalHost: boolean,
): false | { rejectUnauthorized: boolean } {
  if (sslmodeParam === "disable" || isLocalHost) return false;
  if (isAzureDatabaseHost(host) || sslmodeParam === "verify-full" || sslmodeParam === "verify-ca") {
    return { rejectUnauthorized: true };
  }
  return { rejectUnauthorized: false };
}
