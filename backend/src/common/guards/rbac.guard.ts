import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RoleCode } from '@prisma/client';
import { PERMISSIONS_KEY, ROLES_KEY } from '../decorators/auth.decorators';
import { AuthUser } from '../decorators/current-user.decorator';

@Injectable()
export class RbacGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<RoleCode[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles && !requiredPermissions) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user: AuthUser | undefined = request.user;
    if (!user) {
      throw new ForbiddenException('Access denied: unauthenticated');
    }

    // Super Admin bypasses permission checks only if explicitly SUPER_ADMIN, unless specific roles exclude them
    if (requiredRoles && requiredRoles.length > 0) {
      if (!requiredRoles.includes(user.roleCode)) {
        throw new ForbiddenException(`Role ${user.roleCode} is not authorized for this resource`);
      }
    }

    if (requiredPermissions && requiredPermissions.length > 0) {
      if (user.roleCode === RoleCode.SUPER_ADMIN) return true;
      const hasAll = requiredPermissions.every((perm) => user.permissions.includes(perm));
      if (!hasAll) {
        throw new ForbiddenException(`Missing required permission(s): ${requiredPermissions.join(', ')}`);
      }
    }

    return true;
  }
}
