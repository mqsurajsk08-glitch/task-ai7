import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { RoleCode } from '@prisma/client';

export interface AuthUser {
  id: string;
  email: string;
  roleCode: RoleCode;
  roleId: string;
  permissions: string[];
  sessionId: string;
  firstName?: string;
  lastName?: string;
  departmentId?: string | null;
}

export const CurrentUser = createParamDecorator(
  (data: keyof AuthUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user: AuthUser | undefined = request.user;
    if (!user) return undefined;
    return data ? user[data] : user;
  },
);
