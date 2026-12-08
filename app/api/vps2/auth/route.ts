import crypto from 'node:crypto';
import { runtimeEnv } from '../../../../server/runtime-env';
import {
  hashPassword,
  verifyPassword,
  createSessionToken,
  buildSessionCookie,
  buildClearSessionCookie,
  readSessionFromRequest,
} from '../../../../server/auth';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
  Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });

async function getUsers() {
  const r = await runtimeEnv.DB.prepare(
    'SELECT data, version, archived FROM vps2_entities WHERE kind = ? AND archived = 0'
  )
    .bind('users')
    .all<{ data: string; version: number; archived: number }>();
  return r.results.map((row) => ({
    ...JSON.parse(row.data),
    version: row.version,
    archived: !!row.archived,
  }));
}

async function saveUserPasswordHash(user: any, passwordHash: string) {
  const next = { ...user, passwordHash, updated: new Date().toISOString() };
  delete next.version;
  delete next.archived;
  await runtimeEnv.DB.prepare(
    'UPDATE vps2_entities SET data = ?, version = version + 1, updated = ? WHERE id = ?'
  )
    .bind(JSON.stringify(next), new Date().toISOString(), `users:${user.id}`)
    .run();
}

async function verifyAgainstLegacyIfConfigured(username: string, password: string): Promise<boolean> {
  const legacyUrl = runtimeEnv.VPS_LEGACY_AUTH_URL;
  if (!legacyUrl) return false;
  try {
    const res = await fetch(legacyUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: new URL(legacyUrl).origin,
      },
      body: JSON.stringify({ action: 'login', username, password }),
      cache: 'no-store',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  try {
    const url = new URL(req.url);
    const isSecure = url.protocol === 'https:';
    const body = (await req.json().catch(() => ({}))) as Record<string, any>;
    const action = String(body.action || 'login').trim();

    if (action === 'logout') {
      return json(
        { ok: true },
        200,
        { 'Set-Cookie': buildClearSessionCookie(isSecure) }
      );
    }

    if (action === 'login') {
      const identifier = String(body.username || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!identifier || !password) {
        return json({ error: 'Informe seu usuário e senha.' }, 400);
      }

      const users = await getUsers();
      const user = users.find(
        (u) =>
          u.active !== false &&
          (String(u.username || '').toLowerCase() === identifier ||
            String(u.id || '').toLowerCase() === identifier ||
            (u.email && String(u.email).toLowerCase() === identifier))
      );

      if (!user) {
        return json({ error: 'Usuário ou senha inválidos.' }, 401);
      }

      let valid = false;
      if (user.passwordHash) {
        valid = verifyPassword(password, user.passwordHash);
      } else {
        valid = await verifyAgainstLegacyIfConfigured(user.username || user.id, password);
        if (valid) {
          await saveUserPasswordHash(user, hashPassword(password));
        }
      }

      if (!valid) {
        return json({ error: 'Usuário ou senha inválidos.' }, 401);
      }

      const ownerEmail = runtimeEnv.VPS_OWNER_EMAIL.toLowerCase();
      const isOwner =
        user.id === 'daniel' ||
        (!!ownerEmail && String(user.email || '').toLowerCase() === ownerEmail);

      const token = createSessionToken({
        userId: user.id,
        username: user.username || user.id,
        email: String(user.email || '').toLowerCase(),
        owner: isOwner,
      });

      return json(
        {
          ok: true,
          actor: {
            id: user.id,
            name: user.name,
            role: user.role,
            username: user.username || user.id,
            owner: isOwner,
          },
        },
        200,
        { 'Set-Cookie': buildSessionCookie(token, isSecure) }
      );
    }

    if (action === 'setPassword') {
      const session = readSessionFromRequest(req);
      if (!session) {
        return json({ error: 'Entre com sua conta para alterar a senha.' }, 401);
      }
      const targetUserId = String(body.userId || session.userId).trim();
      if (targetUserId !== session.userId && !session.owner) {
        return json({ error: 'Somente a direção pode definir a senha de outro usuário.' }, 403);
      }
      const newPassword = String(body.password || '');
      if (newPassword.length < 6) {
        return json({ error: 'Use uma senha com pelo menos 6 caracteres.' }, 400);
      }
      const users = await getUsers();
      const target = users.find((u) => u.id === targetUserId);
      if (!target) {
        return json({ error: 'Usuário não encontrado.' }, 404);
      }
      await saveUserPasswordHash(target, hashPassword(newPassword));
      return json({ ok: true });
    }

    if (action === 'staffResetRequest') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!email) {
        return json({ error: 'Informe seu e-mail cadastrado.' }, 400);
      }
      const users = await getUsers();
      const user = users.find((u) => String(u.email || '').toLowerCase() === email && u.active !== false);
      if (user) {
        const resetToken = crypto.randomBytes(24).toString('hex');
        const expiresAt = Date.now() + 1000 * 60 * 30;
        await runtimeEnv.DB.prepare(
          'INSERT OR REPLACE INTO vps2_settings(id, value) VALUES(?, ?)'
        )
          .bind(`reset:${resetToken}`, JSON.stringify({ userId: user.id, expiresAt }))
          .run();
      }
      return json({
        ok: true,
        message: 'Se houver cadastro ativo com este e-mail, procure a direção para confirmar a redefinição.',
      });
    }

    if (action === 'staffResetClaim') {
      const resetToken = String(body.resetToken || '').trim();
      const newPassword = String(body.password || '');
      if (!resetToken || newPassword.length < 6) {
        return json({ error: 'Token inválido ou senha com menos de 6 caracteres.' }, 400);
      }
      const row = await runtimeEnv.DB.prepare('SELECT value FROM vps2_settings WHERE id = ?')
        .bind(`reset:${resetToken}`)
        .first<{ value: string }>();
      if (!row) return json({ error: 'Token de redefinição inválido ou expirado.' }, 400);
      const parsed = JSON.parse(row.value);
      if (!parsed.expiresAt || parsed.expiresAt < Date.now()) {
        return json({ error: 'Token expirado. Solicite um novo.' }, 400);
      }
      const users = await getUsers();
      const user = users.find((u) => u.id === parsed.userId);
      if (!user) return json({ error: 'Usuário não encontrado.' }, 404);
      await saveUserPasswordHash(user, hashPassword(newPassword));
      await runtimeEnv.DB.prepare('DELETE FROM vps2_settings WHERE id = ?')
        .bind(`reset:${resetToken}`)
        .run();
      return json({ ok: true });
    }

    return json({ error: 'Ação inválida.' }, 400);
  } catch (e: any) {
    return json({ error: e?.message || 'Erro interno ao autenticar.' }, 500);
  }
}
