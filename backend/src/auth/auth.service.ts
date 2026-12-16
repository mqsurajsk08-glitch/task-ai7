import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { v4 as uuid } from 'uuid';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { decryptText, encryptText } from '../common/utils/crypto.util';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { ChangePasswordDto, LoginDto } from './auth.dto';
import { invalidateCachedSession } from './jwt.strategy';

let cachedSessionTimeoutMins: { value: number; expiresAt: number } | null = null;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly audit: AuditService,
  ) {}

  private hashRefreshToken(raw: string): string {
    return `sha256:${crypto.createHash('sha256').update(raw).digest('hex')}`;
  }

  private async verifyRefreshToken(raw: string, storedHash: string): Promise<boolean> {
    if (storedHash.startsWith('sha256:')) {
      const expected = Buffer.from(this.hashRefreshToken(raw), 'utf8');
      const actual = Buffer.from(storedHash, 'utf8');
      return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
    }
    return bcrypt.compare(raw, storedHash);
  }

  async warmPool(): Promise<void> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      // ignore warmup errors
    }
  }

  private getAccessSecret() {
    return process.env.JWT_ACCESS_SECRET || 'ai7-task-access-secret-key-production-change-me-123456';
  }

  private getRefreshSecret() {
    return process.env.JWT_REFRESH_SECRET || 'ai7-task-refresh-secret-key-production-change-me-123456';
  }

  async login(dto: LoginDto, meta: { ip?: string; userAgent?: string }) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
        profile: { include: { department: true, team: true } },
      },
    });

    if (!user || user.deletedAt) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.isActive) {
      throw new ForbiddenException('Account deactivated. Contact AI7 HR or Super Admin.');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new ForbiddenException('Account temporarily locked due to failed attempts. Try again later.');
    }

    const validPassword = await bcrypt.compare(dto.password, user.passwordHash);
    if (!validPassword) {
      const attempts = user.failedLoginAttempts + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: attempts,
          lockedUntil: attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null,
        },
      });
      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.role.code,
        action: 'LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        ipAddress: meta.ip,
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.mfaEnabled) {
      if (!dto.mfaCode) {
        return {
          mfaRequired: true,
          message: 'Multi-factor authentication code required',
        };
      }
      if (!user.mfaSecretEncrypted) {
        throw new UnauthorizedException('MFA configuration missing');
      }
      const { authenticator } = require('otplib');
      const secret = decryptText(user.mfaSecretEncrypted);
      const isValidToken = authenticator.verify({ token: dto.mfaCode, secret });
      if (!isValidToken) {
        throw new UnauthorizedException('Invalid MFA code');
      }
    }

    let sessionTimeoutMins = 10080;
    if (cachedSessionTimeoutMins && cachedSessionTimeoutMins.expiresAt > Date.now()) {
      sessionTimeoutMins = cachedSessionTimeoutMins.value;
    } else {
      const settings = await this.prisma.companySetting.findFirst({ select: { sessionTimeoutMins: true } });
      sessionTimeoutMins = settings?.sessionTimeoutMins || 10080;
      cachedSessionTimeoutMins = { value: sessionTimeoutMins, expiresAt: Date.now() + 300_000 };
    }
    const sessionId = uuid();
    const refreshRaw = `${sessionId}.${uuid()}`;
    const refreshTokenHash = this.hashRefreshToken(refreshRaw);
    const expiresAt = new Date(Date.now() + sessionTimeoutMins * 60 * 1000);

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          sub: user.id,
          email: user.email,
          roleCode: user.role.code,
          sessionId,
        },
        { secret: this.getAccessSecret(), expiresIn: (process.env.JWT_ACCESS_EXPIRES_IN || '15m') as any },
      ),
      this.jwtService.signAsync(
        { sub: user.id, sessionId, token: refreshRaw },
        { secret: this.getRefreshSecret(), expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN || '7d') as any },
      ),
      this.prisma.userSession.create({
        data: {
          id: sessionId,
          userId: user.id,
          refreshTokenHash,
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
          expiresAt,
        },
      }),
      this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: user.role.code,
          action: 'LOGIN_SUCCESS',
          entityType: 'UserSession',
          entityId: sessionId,
          ipAddress: meta.ip ?? null,
        },
      }),
    ]);

    return {
      mfaRequired: false,
      accessToken,
      refreshToken,
      expiresAt,
      user: this.sanitizeUser(user),
    };
  }

  async refresh(refreshToken: string) {
    let payload: { sub: string; sessionId: string; token: string };
    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.getRefreshSecret(),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sessionId },
      include: {
        user: {
          include: {
            role: { include: { permissions: { include: { permission: true } } } },
            profile: { include: { department: true, team: true } },
          },
        },
      },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new UnauthorizedException('Session expired or revoked');
    }

    if (!session.user.isActive || session.user.deletedAt) {
      throw new ForbiddenException('Account is inactive');
    }

    const matches = await this.verifyRefreshToken(payload.token, session.refreshTokenHash);
    if (!matches) {
      await this.prisma.userSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token reuse detected');
    }

    const newRaw = `${session.id}.${uuid()}`;
    const newHash = this.hashRefreshToken(newRaw);
    const [accessToken, nextRefreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          sub: session.user.id,
          email: session.user.email,
          roleCode: session.user.role.code,
          sessionId: session.id,
        },
        { secret: this.getAccessSecret(), expiresIn: (process.env.JWT_ACCESS_EXPIRES_IN || '15m') as any },
      ),
      this.jwtService.signAsync(
        { sub: session.user.id, sessionId: session.id, token: newRaw },
        { secret: this.getRefreshSecret(), expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN || '7d') as any },
      ),
      this.prisma.userSession.update({
        where: { id: session.id },
        data: { refreshTokenHash: newHash },
      }),
    ]);

    return {
      accessToken,
      refreshToken: nextRefreshToken,
      user: this.sanitizeUser(session.user),
    };
  }

  async logout(user: AuthUser) {
    invalidateCachedSession(user.sessionId);
    await this.prisma.userSession.updateMany({
      where: { id: user.sessionId, userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.roleCode,
      action: 'LOGOUT',
      entityType: 'UserSession',
      entityId: user.sessionId,
    });
    return { loggedOut: true };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
        profile: {
          include: {
            department: true,
            team: true,
            workSchedule: true,
            manager: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true, designation: true } } } },
          },
        },
      },
    });
    if (!user) throw new UnauthorizedException('User not found');
    return this.sanitizeUser(user);
  }

  async changePassword(user: AuthUser, dto: ChangePasswordDto) {
    const record = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!record) throw new UnauthorizedException();
    const ok = await bcrypt.compare(dto.currentPassword, record.passwordHash);
    if (!ok) throw new BadRequestException('Current password is incorrect');
    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.roleCode,
      action: 'PASSWORD_CHANGED',
      entityType: 'User',
      entityId: user.id,
    });
    return { updated: true };
  }

  async setupMfa(user: AuthUser) {
    const { authenticator } = require('otplib');
    const QRCode = require('qrcode');
    const secret = authenticator.generateSecret();
    const otpauthUrl = authenticator.keyuri(user.email, 'TASK by AI7', secret);
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { mfaSecretEncrypted: encryptText(secret) },
    });
    return { secret, otpauthUrl, qrCodeDataUrl };
  }

  async enableMfa(user: AuthUser, code: string) {
    const { authenticator } = require('otplib');
    const record = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!record?.mfaSecretEncrypted) {
      throw new BadRequestException('Run MFA setup first');
    }
    const secret = decryptText(record.mfaSecretEncrypted);
    const ok = authenticator.verify({ token: code, secret });
    if (!ok) throw new BadRequestException('Invalid verification code');
    await this.prisma.user.update({ where: { id: user.id }, data: { mfaEnabled: true } });
    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.roleCode,
      action: 'MFA_ENABLED',
      entityType: 'User',
      entityId: user.id,
    });
    return { mfaEnabled: true };
  }

  async disableMfa(user: AuthUser, code: string) {
    const { authenticator } = require('otplib');
    const record = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!record?.mfaEnabled || !record.mfaSecretEncrypted) {
      throw new BadRequestException('MFA is not enabled');
    }
    const secret = decryptText(record.mfaSecretEncrypted);
    const ok = authenticator.verify({ token: code, secret });
    if (!ok) throw new BadRequestException('Invalid verification code');
    await this.prisma.user.update({
      where: { id: user.id },
      data: { mfaEnabled: false, mfaSecretEncrypted: null },
    });
    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.roleCode,
      action: 'MFA_DISABLED',
      entityType: 'User',
      entityId: user.id,
    });
    return { mfaEnabled: false };
  }

  private sanitizeUser(user: any) {
    return {
      id: user.id,
      email: user.email,
      isActive: user.isActive,
      mfaEnabled: user.mfaEnabled,
      lastLoginAt: user.lastLoginAt,
      role: {
        id: user.role.id,
        code: user.role.code,
        name: user.role.name,
      },
      permissions: user.role.permissions.map((rp: any) => rp.permission.key),
      profile: user.profile,
    };
  }
}
