import { createClient } from '@libsql/client/web';
import { put } from '@vercel/blob';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

const filesOnly = process.argv.includes('--files-only');
const extrasOnly = process.argv.includes('--extras-only');
const backupDir = process.argv.slice(2).find((a) => !a.startsWith('--')) || path.resolve(process.cwd(), '../backup_pkg');
const dbUrl = process.env.TURSO_DATABASE_URL || 'file:./local-vps2.db';
const authToken = process.env.TURSO_AUTH_TOKEN;
const blobToken = process.env.BLOB_READ_WRITE_TOKEN;

const client = createClient(authToken ? { url: dbUrl, authToken } : { url: dbUrl });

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

const state = JSON.parse(await fs.readFile(path.join(backupDir, 'vps2_state_2026-12-08.json'), 'utf8'));
const archives = JSON.parse(await fs.readFile(path.join(backupDir, 'vps2_archives_2026-12-08.json'), 'utf8'));

const kinds = [
  'people', 'classes', 'attendance', 'letters', 'gifts', 'health', 'sponsors',
  'requests', 'replacements', 'notifications', 'users', 'enrollments', 'points',
  'reviews', 'monthlyPlans', 'attendanceNotes', 'sponsorEvents', 'noProject', 'staff',
];

const now = new Date().toISOString();
const stmts = [];
const extraStmts = [];

for (const item of state.brRegistrations?.rows || []) {
  const recordId = item.id || crypto.randomUUID();
  const version = Number(item.version || 1);
  const updated = item.updatedAt || item.updated || now;
  const clean = { ...item, id: recordId };
  delete clean.version;
  delete clean.archived;
  delete clean.derived;
  extraStmts.push({
    sql: 'INSERT OR REPLACE INTO vps2_entities(id, kind, data, version, archived, updated) VALUES(?,?,?,?,0,?)',
    args: [`brRegistrations:${recordId}`, 'brRegistrations', JSON.stringify(clean), version, updated],
  });
}

for (const item of state.profileUpdates?.rows || []) {
  const recordId = item.id || crypto.randomUUID();
  const version = Number(item.version || 1);
  const updated = item.updatedAt || item.updated || now;
  const clean = { ...item, id: recordId };
  delete clean.version;
  delete clean.archived;
  extraStmts.push({
    sql: 'INSERT OR REPLACE INTO vps2_entities(id, kind, data, version, archived, updated) VALUES(?,?,?,?,0,?)',
    args: [`profileUpdates:${recordId}`, 'profileUpdates', JSON.stringify(clean), version, updated],
  });
}

for (const item of state.rosterChecks || []) {
  const recordId = item.id || crypto.randomUUID();
  const version = Number(item.version || 1);
  const updated = item.updated || now;
  const clean = { ...item, id: recordId };
  delete clean.version;
  delete clean.archived;
  extraStmts.push({
    sql: 'INSERT OR REPLACE INTO vps2_entities(id, kind, data, version, archived, updated) VALUES(?,?,?,?,0,?)',
    args: [`rosterChecks:${recordId}`, 'rosterChecks', JSON.stringify(clean), version, updated],
  });
}

if (extrasOnly) {
  for (let i = 0; i < extraStmts.length; i += 100) {
    await client.batch(extraStmts.slice(i, i + 100), 'write');
  }
  await client.execute({
    sql: 'INSERT INTO vps2_audit(id, actor, profile, action, resource, record_id, before, after, created) VALUES(?,?,?,?,?,?,?,?,?)',
    args: [crypto.randomUUID(), 'migration', 'daniel', 'importar inscrições BR e pendências', 'migration', 'extras-2026-12-08', null, JSON.stringify({ brRegistrations: (state.brRegistrations?.rows || []).length, profileUpdates: (state.profileUpdates?.rows || []).length, rosterChecks: (state.rosterChecks || []).length }), now],
  });
  console.log(`Imported ${extraStmts.length} extra statements (brRegistrations: ${(state.brRegistrations?.rows || []).length}, profileUpdates: ${(state.profileUpdates?.rows || []).length}, rosterChecks: ${(state.rosterChecks || []).length}).`);
  process.exit(0);
}
stmts.push(...extraStmts);

for (const kind of kinds) {
  const items = Array.isArray(state[kind]) ? state[kind] : [];
  for (const item of items) {
    const recordId = item.id || crypto.randomUUID();
    const version = Number(item.version || 1);
    const updated = item.updated || now;
    const clean = { ...item, id: recordId };
    delete clean.version;
    delete clean.archived;
    if (kind === 'users' && recordId === 'daniel' && !clean.passwordHash) {
      clean.passwordHash = hashPassword(process.env.VPS_DANIEL_PASSWORD || 'vpsdanielvasco');
    }
    stmts.push({
      sql: 'INSERT OR REPLACE INTO vps2_entities(id, kind, data, version, archived, updated) VALUES(?,?,?,?,0,?)',
      args: [`${kind}:${recordId}`, kind, JSON.stringify(clean), version, updated],
    });
  }
}

for (const item of archives.records || []) {
  const kind = item.kind;
  const recordId = item.id;
  if (!kind || !recordId) continue;
  const version = Number(item.version || 1);
  const clean = { ...item };
  delete clean.kind;
  delete clean.version;
  stmts.push({
    sql: 'INSERT OR REPLACE INTO vps2_entities(id, kind, data, version, archived, updated) VALUES(?,?,?,?,1,?)',
    args: [`${kind}:${recordId}`, kind, JSON.stringify(clean), version, item.archivedAt || now],
  });
}

for (const a of state.audit || []) {
  stmts.push({
    sql: 'INSERT OR IGNORE INTO vps2_audit(id, actor, profile, action, resource, record_id, before, after, created) VALUES(?,?,?,?,?,?,?,?,?)',
    args: [
      a.id || crypto.randomUUID(),
      a.actor || 'daniel',
      a.profile || 'daniel',
      a.action || 'importar',
      a.resource || 'sistema',
      a.record_id || '',
      a.before || null,
      a.after || null,
      a.created || now,
    ],
  });
}

if (!filesOnly) {
  // Batch execute in chunks of 100
  for (let i = 0; i < stmts.length; i += 100) {
    await client.batch(stmts.slice(i, i + 100), 'write');
  }
  console.log(`Imported ${stmts.length} database statements.`);
} else {
  console.log('Skipping DB entities (--files-only).');
}

const blobAccess = process.env.BLOB_ACCESS === 'public' ? 'public' : 'private';

async function storeBlob(key, bytes, contentType) {
  if (blobToken) {
    const res = await put(key, Buffer.from(bytes), {
      access: blobAccess,
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType,
      token: blobToken,
    });
    return res.pathname || key;
  }
  const localPath = path.join(process.cwd(), '.local-blob', key);
  await fs.mkdir(path.dirname(localPath), { recursive: true });
  await fs.writeFile(localPath, bytes);
  return key;
}

// Upload photos
const photosDir = path.join(backupDir, 'photos');
const photoEntries = await fs.readdir(photosDir).catch(() => []);
let photoCount = photoEntries.length;
if (!filesOnly) {
  photoCount = 0;
  for (const fn of photoEntries) {
    const ext = path.extname(fn).toLowerCase();
    const personId = path.basename(fn, ext);
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const bytes = await fs.readFile(path.join(photosDir, fn));
    const key = `vps2/people/${personId}/photo${ext}`;
    const storageKey = await storeBlob(key, bytes, mime);
    await client.execute({
      sql: 'INSERT OR REPLACE INTO vps2_files(id, kind, record_id, name, mime, size, storage_key, actor, created) VALUES(?,?,?,?,?,?,?,?,?)',
      args: [`photo:${personId}`, 'people', personId, fn, mime, bytes.length, storageKey, 'migration', now],
    });
    photoCount++;
  }
  console.log(`Imported ${photoCount} photos.`);
} else {
  console.log(`Skipping ${photoCount} photos (--files-only).`);
}

// Upload attachments
const filesDir = path.join(backupDir, 'files');
const fileEntries = await fs.readdir(filesDir).catch(() => []);
const fileMetaMap = new Map((state.files || []).map((f) => [f.id, f]));
let fileCount = 0;
for (const fn of fileEntries) {
  const sep = fn.indexOf('_');
  const fid = sep > 0 ? fn.slice(0, sep) : fn;
  const meta = fileMetaMap.get(fid) || { id: fid, kind: 'letters', record_id: '', name: fn, mime: 'application/octet-stream' };
  const bytes = await fs.readFile(path.join(filesDir, fn));
  const safeKind = String(meta.kind || 'letters').replace(/[^a-zA-Z0-9_-]/g, '') || 'letters';
  const safeRecord = String(meta.record_id || 'unlinked').replace(/[^a-zA-Z0-9_:-]/g, '') || 'unlinked';
  const safeName = String(meta.name || fn).replace(/[\\/]+/g, '_').trim() || fn;
  const key = `vps2/${safeKind}/${safeRecord}/${fid}_${safeName}`.replace(/\/+/g, '/');
  const storageKey = await storeBlob(key, bytes, meta.mime || 'application/octet-stream');
  await client.execute({
    sql: 'INSERT OR REPLACE INTO vps2_files(id, kind, record_id, name, mime, size, storage_key, actor, created) VALUES(?,?,?,?,?,?,?,?,?)',
    args: [fid, meta.kind || 'letters', meta.record_id || '', meta.name || fn, meta.mime || 'application/octet-stream', bytes.length, storageKey, 'migration', now],
  });
  fileCount++;
}
console.log(`Imported ${fileCount} attachment files.`);

const summary = JSON.stringify({
  completedAt: now,
  participants: (state.people || []).length,
  classes: (state.classes || []).length,
  enrollments: (state.enrollments || []).length,
  attendance: (state.attendance || []).length,
  users: (state.users || []).length,
  points: (state.points || []).length,
  photos: photoCount,
  letterFiles: fileCount,
});
await client.batch([
  {
    sql: "INSERT OR REPLACE INTO vps2_settings(id, value) VALUES('migration_complete', ?)",
    args: [summary],
  },
  {
    sql: "INSERT OR REPLACE INTO vps2_settings(id, value) VALUES('migration_report', ?)",
    args: [summary],
  },
  {
    sql: "INSERT OR REPLACE INTO vps2_settings(id, value) VALUES('initialized', ?)",
    args: [now],
  },
], 'write');
console.log('Migration complete!', summary);
