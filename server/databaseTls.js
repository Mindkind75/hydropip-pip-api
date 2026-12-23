import { isIP } from "node:net";

// Render's short private database hostname uses a self-signed certificate.
// For HydroPip's Ohio database the provider's full hostname supports verify-full.
// Keep the same instance, database name, port and credentials.
export function databaseOptions(env = process.env) {
  let url;
  try {
    url = new URL(env.DATABASE_URL);
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname) throw Error();
  } catch {
    throw Error("A valid Postgres DATABASE_URL is required.");
  }

  // pg parses the URL after merging options. Remove TLS overrides before pg sees it.
  for (const key of [...url.searchParams.keys()]) {
    if (/^(host|hostaddr|connectionString|stream)$/i.test(key)) {
      throw Error("Specify the database host in the URL authority.");
    }
    if (/^(ssl.*|uselibpqcompat)$/i.test(key)) url.searchParams.delete(key);
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const testOnly = ["test", "development"].includes(env.NODE_ENV) && !env.RENDER;
  if (local && testOnly && env.PIP_DATABASE_SSL === "false") {
    return { connectionString: url.href, ssl: false };
  }
  if (isIP(url.hostname.replace(/^\[|\]$/g, ""))) {
    throw Error("Use the provider DNS name for a verified Postgres connection.");
  }
  if (env.RENDER === "true" && /^dpg-[a-z0-9]+-[a-z]$/.test(url.hostname)) {
    const region = env.PIP_DATABASE_RENDER_REGION || "ohio";
    if (!/^[a-z]+$/.test(region)) throw Error("Invalid Render database region.");
    url.hostname += "." + region + "-postgres.render.com";
  }
  const ca = env.PIP_DATABASE_CA_PEM?.trim().replace(/\\n/g, "\n");
  return {
    connectionString: url.href,
    ssl: { rejectUnauthorized: true, minVersion: "TLSv1.2", ...(ca ? { ca } : {}) }
  };
}

// Use a disposable pool so the readiness check exercises a fresh handshake twice.
// This reads no member data and runs before the process accepts any traffic.
export async function checkDatabaseTls(Pool, env = process.env) {
  const options = databaseOptions(env);
  if (!options.ssl) return;
  const pool = new Pool({ ...options, max: 1, connectionTimeoutMillis: 8000, query_timeout: 5000 });
  try {
    for (let i = 0; i < 2; i++) {
      const client = await pool.connect();
      try {
        if (!client.connection.stream.authorized) throw Error("Unverified Postgres TLS connection.");
        await client.query("select 1");
      } finally {
        client.release(true);
      }
    }
  } finally {
    await pool.end();
  }
}
