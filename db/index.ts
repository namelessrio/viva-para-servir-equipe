import { createClient } from "@libsql/client/web";
import { drizzle } from "drizzle-orm/libsql/web";
import * as schema from "./schema";

export function getDb() {
  const url = process.env.TURSO_DATABASE_URL || process.env.LIBSQL_URL || "";
  if (!url) {
    throw new Error("Defina TURSO_DATABASE_URL para conectar ao banco remoto.");
  }
  const authToken = process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN;
  const client = createClient(authToken ? { url, authToken } : { url });
  return drizzle(client, { schema });
}
