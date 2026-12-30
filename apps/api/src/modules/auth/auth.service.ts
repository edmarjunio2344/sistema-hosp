import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import * as OTPAuth from 'otpauth';
import * as QRCode from 'qrcode';
import { randomBytes } from 'node:crypto';
import { OriginSurface, UserDto, UserRole } from '@rdt/shared';
import { DatabaseService } from '../../database/database.service';
import { AuditService } from '../audit/audit.service';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../../common/crypto.util';

export interface AuthRequestMeta {
  ipAddress: string;
  userAgent: string;
  originSurface: OriginSurface;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  private getAccessSecret(): string {
    return (
      process.env.JWT_ACCESS_SECRET ||
      'rdt_dev_access_secret_key_change_in_prod_2026_secure'
    );
  }

  private signAccessToken(user: {
    id: string;
    email: string;
    role: UserRole;
  }): string {
    const expiresIn = (process.env.JWT_ACCESS_EXPIRES_IN || '15m') as any;
    return jwt.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        type: 'access',
      },
      this.getAccessSecret(),
      { expiresIn },
    );
  }

  private async issueSessionTokens(
    user: {
      id: string;
      name: string;
      email: string;
      role: UserRole;
      department_id: string | null;
      department_name?: string | null;
      two_factor_enabled: boolean;
      is_active: boolean;
      created_at: Date | string;
    },
    meta: AuthRequestMeta,
  ) {
    const accessToken = this.signAccessToken(user);
    const rawRefreshToken = randomBytes(48).toString('hex');
    const tokenHash = sha256Hex(rawRefreshToken);
    const days =
      meta.originSurface === 'EXTENSION'
        ? Number(process.env.JWT_EXTENSION_REFRESH_EXPIRES_DAYS || 365)
        : Number(process.env.JWT_REFRESH_EXPIRES_DAYS || 7);

    await this.db.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, ip_address, user_agent, origin_surface, expires_at)
       VALUES ($1, $2, $3, $4, $5, clock_timestamp() + ($6 || ' days')::interval)`,
      [
        user.id,
        tokenHash,
        meta.ipAddress,
        meta.userAgent,
        meta.originSurface,
        String(days),
      ],
    );

    const accessRes = await this.db.query<{ department_id: string; name: string }>(
      `SELECT uda.department_id, d.name
       FROM user_department_access uda
       JOIN departments d ON d.id = uda.department_id
       WHERE uda.user_id = $1
       ORDER BY d.name ASC`,
      [user.id],
    );
    const allowedIdsSet = new Set<string>();
    const allowedNamesMap = new Map<string, string>();
    if (user.department_id) {
      allowedIdsSet.add(user.department_id);
      if (user.department_name) allowedNamesMap.set(user.department_id, user.department_name);
    }
    for (const r of accessRes.rows) {
      allowedIdsSet.add(r.department_id);
      allowedNamesMap.set(r.department_id, r.name);
    }

    const userDto: UserDto = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      departmentId: user.department_id,
      departmentName: user.department_name ?? null,
      allowedDepartmentIds: Array.from(allowedIdsSet),
      allowedDepartmentNames: Array.from(allowedIdsSet)
        .map((id) => allowedNamesMap.get(id))
        .filter((n): n is string => Boolean(n)),
      twoFactorEnabled: user.two_factor_enabled,
      isActive: user.is_active,
      createdAt: new Date(user.created_at).toISOString(),
    };

    return {
      requiresTwoFactor: false as const,
      accessToken,
      refreshToken: rawRefreshToken,
      user: userDto,
    };
  }

  async login(email: string, password: string, meta: AuthRequestMeta) {
    const normalizedEmail = email.trim().toLowerCase();
    const res = await this.db.query<any>(
      `SELECT u.*, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE lower(u.email) = $1
       LIMIT 1`,
      [normalizedEmail],
    );

    const user = res.rows[0];
    if (!user || !user.is_active || !user.password_hash) {
      await this.auditService.record({
        entityType: 'AUTH',
        entityId: normalizedEmail,
        action: 'LOGIN_FAILED',
        newValues: { email: normalizedEmail, reason: 'USER_NOT_FOUND_OR_INACTIVE' },
        actorOverride: {
          actorId: user?.id ?? null,
          actorEmail: normalizedEmail,
          actorRole: user?.role ?? 'ANONYMOUS',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          originSurface: meta.originSurface,
        },
      });
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }

    const valid = verifyPassword(password, user.password_hash);
    if (!valid) {
      await this.auditService.record({
        entityType: 'AUTH',
        entityId: user.id,
        action: 'LOGIN_FAILED',
        newValues: { email: normalizedEmail, reason: 'INVALID_PASSWORD' },
        actorOverride: {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: user.role,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          originSurface: meta.originSurface,
        },
      });
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }

    if (user.two_factor_enabled) {
      const challengeToken = jwt.sign(
        { sub: user.id, email: user.email, type: '2fa_challenge' },
        this.getAccessSecret(),
        { expiresIn: '5m' },
      );

      await this.auditService.record({
        entityType: 'AUTH',
        entityId: user.id,
        action: 'LOGIN_2FA_CHALLENGE',
        actorOverride: {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: user.role,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          originSurface: meta.originSurface,
        },
      });

      return {
        requiresTwoFactor: true as const,
        challengeToken,
      };
    }

    const session = await this.issueSessionTokens(user, meta);
    await this.auditService.record({
      entityType: 'AUTH',
      entityId: user.id,
      action: 'LOGIN_SUCCESS',
      newValues: { method: 'PASSWORD', originSurface: meta.originSurface },
      actorOverride: {
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        originSurface: meta.originSurface,
      },
    });
    return session;
  }

  async verifyTwoFactor(
    challengeToken: string,
    code: string,
    meta: AuthRequestMeta,
  ) {
    let decoded: jwt.JwtPayload;
    try {
      decoded = jwt.verify(challengeToken, this.getAccessSecret()) as jwt.JwtPayload;
    } catch {
      throw new UnauthorizedException('Desafio 2FA expirado. Faça login novamente.');
    }

    if (decoded.type !== '2fa_challenge' || !decoded.sub) {
      throw new UnauthorizedException('Token de desafio 2FA inválido.');
    }

    const res = await this.db.query<any>(
      `SELECT u.*, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = $1 AND u.is_active = true
       LIMIT 1`,
      [decoded.sub],
    );
    const user = res.rows[0];
    if (!user || !user.two_factor_enabled || !user.two_factor_secret_enc) {
      throw new UnauthorizedException('Configuração 2FA inválida.');
    }

    const cleanCode = code.trim().replace(/\s+/g, '');
    const secretBase32 = decryptSecret(user.two_factor_secret_enc);
    const totp = new OTPAuth.TOTP({
      issuer: 'Gestão de Comunicação',
      label: user.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secretBase32),
    });

    const delta = totp.validate({ token: cleanCode, window: 1 });
    let usedRecoveryCode = false;

    if (delta === null) {
      // Verifica códigos de recuperação
      const recoveryHashes: string[] = Array.isArray(user.two_factor_recovery_hashes)
        ? user.two_factor_recovery_hashes
        : [];
      const candidateHash = sha256Hex(cleanCode.toUpperCase());
      const idx = recoveryHashes.indexOf(candidateHash);
      if (idx === -1) {
        await this.auditService.record({
          entityType: 'AUTH',
          entityId: user.id,
          action: 'LOGIN_2FA_FAILED',
          actorOverride: {
            actorId: user.id,
            actorEmail: user.email,
            actorRole: user.role,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            originSurface: meta.originSurface,
          },
        });
        throw new UnauthorizedException('Código de verificação 2FA inválido.');
      }
      usedRecoveryCode = true;
      const remaining = recoveryHashes.filter((_, i) => i !== idx);
      await this.db.query(
        'UPDATE users SET two_factor_recovery_hashes = $1::jsonb, updated_at = clock_timestamp() WHERE id = $2',
        [JSON.stringify(remaining), user.id],
      );
    }

    const session = await this.issueSessionTokens(user, meta);
    await this.auditService.record({
      entityType: 'AUTH',
      entityId: user.id,
      action: 'LOGIN_2FA_SUCCESS',
      newValues: { usedRecoveryCode, originSurface: meta.originSurface },
      actorOverride: {
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        originSurface: meta.originSurface,
      },
    });

    return session;
  }

  async setupTwoFactor(userId: string) {
    const res = await this.db.query<any>(
      'SELECT id, email, two_factor_enabled FROM users WHERE id = $1 LIMIT 1',
      [userId],
    );
    const user = res.rows[0];
    if (!user) throw new UnauthorizedException();

    const secret = new OTPAuth.Secret({ size: 20 });
    const totp = new OTPAuth.TOTP({
      issuer: 'Gestão de Comunicação',
      label: user.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret,
    });

    const otpauthUrl = totp.toString();
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl);
    const encrypted = encryptSecret(secret.base32);

    await this.db.query(
      'UPDATE users SET two_factor_secret_enc = $1, updated_at = clock_timestamp() WHERE id = $2',
      [encrypted, userId],
    );

    return {
      secret: secret.base32,
      otpauthUrl,
      qrCodeDataUrl,
    };
  }

  async enableTwoFactor(userId: string, code: string) {
    const res = await this.db.query<any>(
      'SELECT id, email, two_factor_secret_enc FROM users WHERE id = $1 LIMIT 1',
      [userId],
    );
    const user = res.rows[0];
    if (!user || !user.two_factor_secret_enc) {
      throw new BadRequestException('Inicie a configuração do 2FA primeiro.');
    }

    const secretBase32 = decryptSecret(user.two_factor_secret_enc);
    const totp = new OTPAuth.TOTP({
      issuer: 'Gestão de Comunicação',
      label: user.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secretBase32),
    });

    if (totp.validate({ token: code.trim(), window: 1 }) === null) {
      throw new BadRequestException('Código TOTP inválido. Verifique o horário do celular.');
    }

    const recoveryCodes = Array.from({ length: 6 }, () =>
      `${randomBytes(2).toString('hex')}-${randomBytes(2).toString('hex')}`.toUpperCase(),
    );
    const recoveryHashes = recoveryCodes.map((c) => sha256Hex(c));

    await this.db.query(
      `UPDATE users
       SET two_factor_enabled = true,
           two_factor_recovery_hashes = $1::jsonb,
           updated_at = clock_timestamp()
       WHERE id = $2`,
      [JSON.stringify(recoveryHashes), userId],
    );

    await this.auditService.record({
      entityType: 'USER',
      entityId: userId,
      action: 'TWO_FACTOR_ENABLED',
      newValues: { twoFactorEnabled: true },
    });

    return { enabled: true, recoveryCodes };
  }

  async disableTwoFactor(userId: string, password: string) {
    const res = await this.db.query<any>(
      'SELECT id, password_hash FROM users WHERE id = $1 LIMIT 1',
      [userId],
    );
    const user = res.rows[0];
    if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
      throw new UnauthorizedException('Senha incorreta para desativar o 2FA.');
    }

    await this.db.query(
      `UPDATE users
       SET two_factor_enabled = false,
           two_factor_secret_enc = NULL,
           two_factor_recovery_hashes = '[]'::jsonb,
           updated_at = clock_timestamp()
       WHERE id = $1`,
      [userId],
    );

    await this.auditService.record({
      entityType: 'USER',
      entityId: userId,
      action: 'TWO_FACTOR_DISABLED',
      previousValues: { twoFactorEnabled: true },
      newValues: { twoFactorEnabled: false },
    });

    return { enabled: false };
  }

  async refreshSession(rawRefreshToken: string | undefined, meta: AuthRequestMeta) {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token não informado.');
    }
    const tokenHash = sha256Hex(rawRefreshToken);

    const res = await this.db.query<any>(
      `SELECT rt.id AS rt_id, rt.origin_surface AS rt_origin_surface, u.*, d.name AS department_name
       FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE rt.token_hash = $1
         AND rt.revoked_at IS NULL
         AND rt.expires_at > clock_timestamp()
         AND u.is_active = true
       LIMIT 1`,
      [tokenHash],
    );

    if (res.rows.length === 0) {
      throw new UnauthorizedException('Sessão expirada ou revogada.');
    }

    const row = res.rows[0];

    // Sessão persistente da Extensão Chrome: estende a validade (365d) mantendo o mesmo
    // refreshToken ativo para sobreviver a reinícios do navegador/PC e chamadas concorrentes
    if (row.rt_origin_surface === 'EXTENSION' || meta.originSurface === 'EXTENSION') {
      const extDays = Number(process.env.JWT_EXTENSION_REFRESH_EXPIRES_DAYS || 365);
      await this.db.query(
        `UPDATE refresh_tokens
         SET expires_at = clock_timestamp() + ($1 || ' days')::interval
         WHERE id = $2`,
        [String(extDays), row.rt_id],
      );
      const accessToken = this.signAccessToken(row);
      const me = await this.getMe(row.id);
      return {
        requiresTwoFactor: false as const,
        accessToken,
        refreshToken: rawRefreshToken,
        user: me.user,
      };
    }

    // Rotação imediata do refresh token usado (sessão Web)
    await this.db.query(
      'UPDATE refresh_tokens SET revoked_at = clock_timestamp() WHERE id = $1',
      [row.rt_id],
    );

    return this.issueSessionTokens(row, meta);
  }

  async logout(rawRefreshToken: string | undefined, userId: string) {
    if (rawRefreshToken) {
      const tokenHash = sha256Hex(rawRefreshToken);
      await this.db.query(
        'UPDATE refresh_tokens SET revoked_at = clock_timestamp() WHERE token_hash = $1',
        [tokenHash],
      );
    }
    await this.auditService.record({
      entityType: 'AUTH',
      entityId: userId,
      action: 'LOGOUT',
    });
    return { loggedOut: true };
  }

  async issueExtensionSession(userId: string, meta: AuthRequestMeta) {
    const res = await this.db.query<any>(
      `SELECT u.*, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = $1 AND u.is_active = true
       LIMIT 1`,
      [userId],
    );
    const user = res.rows[0];
    if (!user) {
      throw new UnauthorizedException('Usuário inválido ou inativo.');
    }

    const session = await this.issueSessionTokens(user, {
      ...meta,
      originSurface: 'EXTENSION',
    });

    await this.auditService.record({
      entityType: 'AUTH',
      entityId: user.id,
      action: 'EXTENSION_SESSION_SYNCED',
      newValues: { email: user.email, originSurface: 'EXTENSION' },
      actorOverride: {
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        originSurface: 'EXTENSION',
      },
    });

    return session;
  }

  async getMe(userId: string) {
    const res = await this.db.query<any>(
      `SELECT u.*, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = $1
       LIMIT 1`,
      [userId],
    );
    const user = res.rows[0];
    if (!user) throw new UnauthorizedException();

    const accessRes = await this.db.query<{ department_id: string; name: string }>(
      `SELECT uda.department_id, d.name
       FROM user_department_access uda
       JOIN departments d ON d.id = uda.department_id
       WHERE uda.user_id = $1
       ORDER BY d.name ASC`,
      [user.id],
    );
    const allowedIdsSet = new Set<string>();
    const allowedNamesMap = new Map<string, string>();
    if (user.department_id) {
      allowedIdsSet.add(user.department_id);
      if (user.department_name) allowedNamesMap.set(user.department_id, user.department_name);
    }
    for (const r of accessRes.rows) {
      allowedIdsSet.add(r.department_id);
      allowedNamesMap.set(r.department_id, r.name);
    }

    const dto: UserDto = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      departmentId: user.department_id,
      departmentName: user.department_name ?? null,
      allowedDepartmentIds: Array.from(allowedIdsSet),
      allowedDepartmentNames: Array.from(allowedIdsSet)
        .map((id) => allowedNamesMap.get(id))
        .filter((n): n is string => Boolean(n)),
      twoFactorEnabled: user.two_factor_enabled,
      isActive: user.is_active,
      createdAt: new Date(user.created_at).toISOString(),
    };

    return {
      user: dto,
      googleSsoConfigured: Boolean(process.env.GOOGLE_CLIENT_ID),
    };
  }

  async getInviteInfo(token: string) {
    const res = await this.db.query<any>(
      `SELECT inv.*, d.name AS department_name, u.name AS inviter_name
       FROM user_invites inv
       JOIN departments d ON d.id = inv.department_id
       JOIN users u ON u.id = inv.created_by_id
       WHERE inv.token = $1
       LIMIT 1`,
      [token],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Link de convite não encontrado.');
    }
    const inv = res.rows[0];
    const expired = new Date(inv.expires_at).getTime() <= Date.now();
    const exhausted = Number(inv.uses_count) >= Number(inv.max_uses);
    const revoked = Boolean(inv.revoked_at);

    return {
      valid: !expired && !exhausted && !revoked,
      reason: revoked
        ? 'Este convite foi cancelado.'
        : expired
          ? 'Este convite expirou.'
          : exhausted
            ? 'Este convite já atingiu o limite de cadastros.'
            : null,
      departmentName: inv.department_name as string,
      role: inv.role as UserRole,
      inviterName: inv.inviter_name as string,
      emailHint: inv.email_hint as string | null,
      expiresAt: new Date(inv.expires_at).toISOString(),
    };
  }

  async acceptInvite(
    token: string,
    body: { name: string; email: string; password: string },
    meta: AuthRequestMeta,
  ) {
    const email = body.email.trim().toLowerCase();
    const name = body.name.trim();
    if (name.length < 3) {
      throw new BadRequestException('Informe seu nome completo.');
    }

    const createdUser = await this.db.transaction(async (tx) => {
      const invRes = await tx.query<any>(
        `SELECT inv.*, d.name AS department_name
         FROM user_invites inv
         JOIN departments d ON d.id = inv.department_id
         WHERE inv.token = $1
         LIMIT 1`,
        [token],
      );
      if (invRes.rows.length === 0) {
        throw new NotFoundException('Link de convite não encontrado.');
      }
      const inv = invRes.rows[0];
      if (inv.revoked_at) {
        throw new BadRequestException('Este convite foi cancelado.');
      }
      if (new Date(inv.expires_at).getTime() <= Date.now()) {
        throw new BadRequestException('Este convite expirou.');
      }
      if (Number(inv.uses_count) >= Number(inv.max_uses)) {
        throw new BadRequestException('Este convite já atingiu o limite de cadastros.');
      }

      const exists = await tx.query(
        'SELECT id FROM users WHERE lower(email) = $1 LIMIT 1',
        [email],
      );
      if (exists.rows.length > 0) {
        throw new ConflictException('Já existe uma conta cadastrada com este e-mail.');
      }

      const passwordHash = hashPassword(body.password);
      const ins = await tx.query<any>(
        `INSERT INTO users (name, email, password_hash, role, department_id, is_active)
         VALUES ($1, $2, $3, $4, $5, true)
         RETURNING *`,
        [name, email, passwordHash, inv.role, inv.department_id],
      );
      const user = ins.rows[0];
      user.department_name = inv.department_name;

      await tx.query(
        'UPDATE user_invites SET uses_count = uses_count + 1 WHERE id = $1',
        [inv.id],
      );

      await this.auditService.record(
        {
          entityType: 'USER',
          entityId: user.id,
          action: 'REGISTER_BY_INVITE',
          newValues: {
            name: user.name,
            email: user.email,
            role: user.role,
            departmentId: user.department_id,
            inviteId: inv.id,
          },
          actorOverride: {
            actorId: user.id,
            actorEmail: user.email,
            actorRole: user.role,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            originSurface: meta.originSurface,
          },
        },
        tx,
      );

      return user;
    });

    return this.issueSessionTokens(createdUser, meta);
  }

  getGoogleAuthUrl(redirectAfter?: string): string {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      throw new BadRequestException(
        'SSO Google Workspace não configurado neste ambiente (defina GOOGLE_CLIENT_ID no .env). Utilize login com e-mail e senha.',
      );
    }
    const callbackUrl =
      process.env.GOOGLE_CALLBACK_URL ||
      'http://localhost:3333/api/v1/auth/google/callback';
    const state = jwt.sign(
      { redirectAfter: redirectAfter || process.env.WEB_URL || 'http://localhost:5173' },
      this.getAccessSecret(),
      { expiresIn: '10m' },
    );

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'online',
      prompt: 'select_account',
      state,
    });
    if (process.env.GOOGLE_ALLOWED_DOMAIN) {
      params.set('hd', process.env.GOOGLE_ALLOWED_DOMAIN);
    }
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async handleGoogleCallback(code: string, state: string, meta: AuthRequestMeta) {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new BadRequestException('Credenciais Google OAuth incompletas.');
    }

    let redirectAfter = process.env.WEB_URL || 'http://localhost:5173';
    try {
      const decoded = jwt.verify(state, this.getAccessSecret()) as any;
      if (decoded?.redirectAfter) redirectAfter = decoded.redirectAfter;
    } catch {
      throw new UnauthorizedException('Parâmetro state OAuth inválido ou expirado.');
    }

    const callbackUrl =
      process.env.GOOGLE_CALLBACK_URL ||
      'http://localhost:3333/api/v1/auth/google/callback';

    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenResp.ok) {
      throw new UnauthorizedException('Falha ao validar autorização com o Google.');
    }
    const tokenJson: any = await tokenResp.json();

    const userInfoResp = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!userInfoResp.ok) {
      throw new UnauthorizedException('Falha ao obter perfil Google Workspace.');
    }
    const profile: any = await userInfoResp.json();

    const allowedDomain = process.env.GOOGLE_ALLOWED_DOMAIN?.trim().toLowerCase();
    if (allowedDomain && String(profile.hd || '').toLowerCase() !== allowedDomain) {
      throw new UnauthorizedException(
        `Domínio Google não autorizado. Utilize uma conta @${allowedDomain}.`,
      );
    }

    const email = String(profile.email || '').toLowerCase();
    const sub = String(profile.sub || '');
    if (!email || !sub || !profile.email_verified) {
      throw new UnauthorizedException('Conta Google sem e-mail verificado.');
    }

    let userRes = await this.db.query<any>(
      `SELECT u.*, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.google_sub = $1 OR lower(u.email) = $2
       LIMIT 1`,
      [sub, email],
    );

    let user = userRes.rows[0];
    if (!user) {
      const created = await this.db.query<any>(
        `INSERT INTO users (name, email, google_sub, role, is_active)
         VALUES ($1, $2, $3, 'FUNCIONARIO', true)
         RETURNING *`,
        [profile.name || email.split('@')[0], email, sub],
      );
      user = created.rows[0];
    } else if (!user.google_sub) {
      await this.db.query(
        'UPDATE users SET google_sub = $1, updated_at = clock_timestamp() WHERE id = $2',
        [sub, user.id],
      );
    }

    if (!user.is_active) {
      throw new UnauthorizedException('Conta corporativa desativada.');
    }

    const session = await this.issueSessionTokens(user, meta);
    await this.auditService.record({
      entityType: 'AUTH',
      entityId: user.id,
      action: 'LOGIN_GOOGLE_SSO',
      newValues: { email, originSurface: meta.originSurface },
      actorOverride: {
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        originSurface: meta.originSurface,
      },
    });

    return { session, redirectAfter };
  }
}
