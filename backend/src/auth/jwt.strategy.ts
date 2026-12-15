import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';

interface CachedSession {
  user: AuthUser;
  expiresAtMs: number;
  cachedUntilMs: number;
}

const SESSION_CACHE = new Map<string, CachedSession>();
const CACHE_TTL_MS = 60_000;

export function invalidateCachedSession(sessionId: string) {
  SESSION_CACHE.delete(sessionId);
}

export function invalidateCachedUser(userId: string) {
  for (const [sid, entry] of SESSION_CACHE.entries()) {
    if (entry.user.id === userId) {
      SESSION_CACHE.delete(sid);
    }
  }
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_ACCESS_SECRET || 'ai7-task-access-secret-key-production-change-me-123456',
    });
  }

  async validate(payload: { sub: string; sessionId: string }): Promise<AuthUser> {
    const now = Date.now();
    const cached = SESSION_CACHE.get(payload.sessionId);
    if (cached && cached.cachedUntilMs > now && cached.expiresAtMs > now) {
      return cached.user;
    }

    // Single roundtrip fetching session + user + role + permissions + profile
    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sessionId },
      include: {
        user: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: { select: { key: true } } } },
              },
            },
            profile: {
              select: {
                firstName: true,
                lastName: true,
                departmentId: true,
              },
            },
          },
        },
      },
    });

    if (!session || session.revokedAt || session.expiresAt.getTime() < now) {
      SESSION_CACHE.delete(payload.sessionId);
      throw new UnauthorizedException('Session expired or revoked');
    }

    const user = session.user;
    if (!user || !user.isActive || user.deletedAt || user.id !== payload.sub) {
      SESSION_CACHE.delete(payload.sessionId);
      throw new UnauthorizedException('Account is inactive or deleted');
    }

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      roleCode: user.role.code,
      roleId: user.role.id,
      permissions: user.role.permissions.map((rp) => rp.permission.key),
      sessionId: session.id,
      firstName: user.profile?.firstName,
      lastName: user.profile?.lastName,
      departmentId: user.profile?.departmentId,
    };

    SESSION_CACHE.set(payload.sessionId, {
      user: authUser,
      expiresAtMs: session.expiresAt.getTime(),
      cachedUntilMs: now + CACHE_TTL_MS,
    });

    return authUser;
  }
}
