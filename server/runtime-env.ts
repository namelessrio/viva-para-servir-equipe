import { createClient, type Client, type InValue, type ResultSet } from '@libsql/client/web';
import { put, del, get as getBlob } from '@vercel/blob';
import fs from 'node:fs/promises';
import path from 'node:path';

let cachedClient: Client | null = null;
let schemaReady: Promise<void> | null = null;

function resolveDbUrl(): string {
  const configured = process.env.TURSO_DATABASE_URL || process.env.LIBSQL_URL;
  if (configured) return configured;
  if (process.env.VERCEL) {
    throw new Error('Banco de dados remoto não configurado na Vercel (defina TURSO_DATABASE_URL e TURSO_AUTH_TOKEN).');
  }
  return 'file:./local-vps2.db';
}

function getLibsqlClient(): Client {
  if (cachedClient) return cachedClient;
  const url = resolveDbUrl();
  const authToken = process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN;
  cachedClient = createClient(authToken ? { url, authToken } : { url });
  return cachedClient;
}

function plainRows<T = Record<string, unknown>>(res: ResultSet): T[] {
  return res.rows.map((row) => {
    const obj: Record<string, unknown> = {};
    for (let i = 0; i < res.columns.length; i++) {
      obj[res.columns[i]] = row[i];
    }
    return obj as T;
  });
}

async function ensureSchema(client: Client) {
  if (!schemaReady) {
    schemaReady = (async () => {
      try {
        await client.executeMultiple(`
          CREATE TABLE IF NOT EXISTS vps2_entities (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            data TEXT NOT NULL,
            version INTEGER NOT NULL DEFAULT 1,
            archived INTEGER NOT NULL DEFAULT 0,
            updated TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS vps2_kind ON vps2_entities(kind);
          CREATE TABLE IF NOT EXISTS vps2_audit (
            id TEXT PRIMARY KEY,
            actor TEXT NOT NULL,
            profile TEXT NOT NULL,
            action TEXT NOT NULL,
            resource TEXT NOT NULL,
            record_id TEXT NOT NULL,
            before TEXT,
            after TEXT,
            created TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS vps2_audit_created ON vps2_audit(created);
          CREATE TABLE IF NOT EXISTS vps2_files (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            record_id TEXT NOT NULL,
            name TEXT NOT NULL,
            mime TEXT NOT NULL,
            size INTEGER NOT NULL,
            storage_key TEXT NOT NULL,
            actor TEXT NOT NULL,
            created TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS vps2_settings (
            id TEXT PRIMARY KEY,
            value TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS vps2_legacy (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            data TEXT NOT NULL,
            snapshot TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS vps2_migration_parts (
            id TEXT PRIMARY KEY,
            sha256 TEXT NOT NULL,
            created TEXT NOT NULL
          );
        `);
      } catch (err) {
        schemaReady = null;
        throw err;
      }
    })();
  }
  return schemaReady;
}

export type PreparedStmt = {
  sql: string;
  args: InValue[];
  bind: (...params: unknown[]) => PreparedStmt;
  first: <T = Record<string, unknown>>() => Promise<T | null>;
  all: <T = Record<string, unknown>>() => Promise<{ results: T[] }>;
  run: () => Promise<{ meta: { changes: number } }>;
};

export type D1LikeDb = {
  prepare: (sql: string) => PreparedStmt;
  batch: (stmts: PreparedStmt[]) => Promise<Array<{ meta: { changes: number }; results: unknown[] }>>;
};

export function getD1(): D1LikeDb {
  const client = getLibsqlClient();
  const makeStmt = (sql: string, args: InValue[] = []): PreparedStmt => ({
    sql,
    args,
    bind(...params: unknown[]) {
      return makeStmt(sql, params.map((v) => (v === undefined ? null : (v as InValue))));
    },
    async first<T = Record<string, unknown>>() {
      await ensureSchema(client);
      const res = await client.execute({ sql, args });
      const rows = plainRows<T>(res);
      return rows[0] ?? null;
    },
    async all<T = Record<string, unknown>>() {
      await ensureSchema(client);
      const res = await client.execute({ sql, args });
      return { results: plainRows<T>(res) };
    },
    async run() {
      await ensureSchema(client);
      const res = await client.execute({ sql, args });
      return { meta: { changes: res.rowsAffected } };
    },
  });

  return {
    prepare(sql: string) {
      return makeStmt(sql);
    },
    async batch(stmts: PreparedStmt[]) {
      await ensureSchema(client);
      const results = await client.batch(
        stmts.map((s) => ({ sql: s.sql, args: s.args })),
        'write'
      );
      return results.map((r) => ({
        meta: { changes: r.rowsAffected },
        results: plainRows(r),
      }));
    },
  };
}

export type BucketObjectLike = {
  body: ReadableStream<Uint8Array>;
  json: <T = any>() => Promise<T>;
};

export type BucketLike = {
  get: (key: string) => Promise<BucketObjectLike | null>;
  put: (key: string, data: Uint8Array, opts?: { httpMetadata?: { contentType?: string } }) => Promise<void>;
  delete: (key: string) => Promise<void>;
};

const LOCAL_BLOB_DIR = path.join(process.cwd(), '.local-blob');

function normalizeBlobPathname(key: string): string {
  if (key.startsWith('http://') || key.startsWith('https://')) {
    try {
      return new URL(key).pathname.replace(/^\/+/, '');
    } catch {
      return key.replace(/^\/+/, '');
    }
  }
  return key.replace(/^\/+/, '');
}

export function getBucket(): BucketLike {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  const hasVercelBlob = !!token || !!process.env.BLOB_STORE_ID;
  const access: 'private' | 'public' = process.env.BLOB_ACCESS === 'public' ? 'public' : 'private';

  if (hasVercelBlob) {
    return {
      async get(key: string) {
        const target = key.startsWith('http://') || key.startsWith('https://') ? key : normalizeBlobPathname(key);
        const result = await getBlob(target, token ? { access, token } : { access });
        if (!result || result.statusCode !== 200 || !result.stream) return null;
        const stream = result.stream as ReadableStream<Uint8Array>;
        return {
          body: stream,
          async json<T = any>() {
            return (await new Response(stream).json()) as T;
          },
        };
      },
      async put(key: string, data: Uint8Array, opts?: { httpMetadata?: { contentType?: string } }) {
        const pathname = normalizeBlobPathname(key);
        await put(pathname, Buffer.from(data), {
          access,
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: opts?.httpMetadata?.contentType || 'application/octet-stream',
          ...(token ? { token } : {}),
        });
      },
      async delete(key: string) {
        const target = key.startsWith('http://') || key.startsWith('https://') ? key : normalizeBlobPathname(key);
        await del(target, token ? { token } : undefined);
      },
    };
  }

  return {
    async get(key: string) {
      const safe = key.replace(/^https?:\/\/[^/]+\//, '').replace(/\.\./g, '_');
      const full = path.join(LOCAL_BLOB_DIR, safe);
      try {
        const data = await fs.readFile(full);
        const bytes = new Uint8Array(data);
        return {
          body: new Blob([bytes]).stream() as ReadableStream<Uint8Array>,
          async json() {
            return JSON.parse(new TextDecoder().decode(bytes));
          },
        };
      } catch {
        return null;
      }
    },
    async put(key: string, data: Uint8Array) {
      const safe = key.replace(/\.\./g, '_');
      const full = path.join(LOCAL_BLOB_DIR, safe);
      await fs.mkdir(path.dirname(full), { recursive: true });
      await fs.writeFile(full, data);
    },
    async delete(key: string) {
      const safe = key.replace(/\.\./g, '_');
      const full = path.join(LOCAL_BLOB_DIR, safe);
      await fs.rm(full, { force: true });
    },
  };
}

export const runtimeEnv = {
  get DB() {
    return getD1();
  },
  get BUCKET() {
    return getBucket();
  },
  get VPS_OWNER_EMAIL() {
    return process.env.VPS_OWNER_EMAIL || 'danieltenorioramos@gmail.com';
  },
  get VPS_STAFF_AUTH_SECRET() {
    return process.env.VPS_STAFF_AUTH_SECRET || process.env.AUTH_SECRET || 'vps2-native-dev-secret-change-me';
  },
  get VPS_PRIVATE_SCHEDULE_SYNC() {
    return process.env.VPS_PRIVATE_SCHEDULE_SYNC || '';
  },
  get VPS_LEGACY_AUTH_URL() {
    return process.env.VPS_LEGACY_AUTH_URL || '';
  },
  get VPS_MIGRATION_MANIFEST_SHA() {
    return process.env.VPS_MIGRATION_MANIFEST_SHA || '';
  },
};
