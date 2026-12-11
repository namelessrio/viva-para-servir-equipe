import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { runtimeEnv as env } from './runtime-env';

export interface StoredTitanMailConfig {
  email: string;
  pass: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  updatedAt?: string;
  updatedBy?: string;
}

const SETTING_ID = 'titan_mail_config_v1';

function deriveKey(): Buffer {
  const secret =
    process.env.VPS_STAFF_AUTH_SECRET ||
    (env as any).VPS_STAFF_AUTH_SECRET ||
    process.env.TURSO_AUTH_TOKEN ||
    'vps2-local-dev-mail-key';
  return createHash('sha256').update(`${secret}:vps2-titan-mail-v1`).digest();
}

function encryptSecret(plain: string): string {
  const key = deriveKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${tag.toString('base64')}.${enc.toString('base64')}`;
}

function decryptSecret(encoded: string): string {
  const [ivB64, tagB64, dataB64] = String(encoded || '').split('.');
  if (!ivB64 || !tagB64 || !dataB64) return '';
  const key = deriveKey();
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const dec = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
  return dec.toString('utf8');
}

export async function getStoredTitanMailConfig(): Promise<StoredTitanMailConfig | null> {
  try {
    if (!env.DB) return null;
    const row: any = await env.DB.prepare('SELECT value FROM vps2_settings WHERE id=?').bind(SETTING_ID).first();
    if (!row?.value) return null;
    const parsed = JSON.parse(String(row.value));
    const pass = decryptSecret(parsed.passEnc || '');
    const email = String(parsed.email || '').trim();
    if (!email || !pass) return null;
    return {
      email,
      pass,
      imapHost: String(parsed.imapHost || 'imap.titan.email').trim(),
      imapPort: Number(parsed.imapPort || 993),
      smtpHost: String(parsed.smtpHost || 'smtp.titan.email').trim(),
      smtpPort: Number(parsed.smtpPort || 465),
      updatedAt: parsed.updatedAt,
      updatedBy: parsed.updatedBy,
    };
  } catch {
    return null;
  }
}

export async function saveStoredTitanMailConfig(cfg: StoredTitanMailConfig): Promise<void> {
  if (!env.DB) throw new Error('Banco de dados indisponível.');
  const payload = {
    email: cfg.email.trim().toLowerCase(),
    passEnc: encryptSecret(cfg.pass),
    imapHost: (cfg.imapHost || 'imap.titan.email').trim(),
    imapPort: Number(cfg.imapPort || 993),
    smtpHost: (cfg.smtpHost || 'smtp.titan.email').trim(),
    smtpPort: Number(cfg.smtpPort || 465),
    updatedAt: new Date().toISOString(),
    updatedBy: cfg.updatedBy || 'daniel',
  };
  await env.DB.prepare(
    'INSERT INTO vps2_settings(id, value) VALUES(?, ?) ON CONFLICT(id) DO UPDATE SET value=excluded.value'
  )
    .bind(SETTING_ID, JSON.stringify(payload))
    .run();
}

export async function clearStoredTitanMailConfig(): Promise<void> {
  if (!env.DB) return;
  await env.DB.prepare('DELETE FROM vps2_settings WHERE id=?').bind(SETTING_ID).run();
}

export async function resolveEffectiveTitanConfig(): Promise<StoredTitanMailConfig | null> {
  const envUser = (process.env.SMTP_USER || '').trim();
  const envPass = (process.env.SMTP_PASS || '').trim();
  if (envUser && envPass) {
    return {
      email: envUser,
      pass: envPass,
      imapHost: (process.env.IMAP_HOST || 'imap.titan.email').trim(),
      imapPort: Number(process.env.IMAP_PORT || 993),
      smtpHost: (process.env.SMTP_HOST || 'smtp.titan.email').trim(),
      smtpPort: Number(process.env.SMTP_PORT || 465),
    };
  }
  return getStoredTitanMailConfig();
}
