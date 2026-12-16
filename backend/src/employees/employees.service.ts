import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EmploymentStatus, EmploymentType, RoleCode } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { invalidateCachedUser } from '../auth/jwt.strategy';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { StorageService } from '../storage/storage.service';
import { CreateDepartmentDto, CreateEmployeeDto, CreateTeamDto, UpdateEmployeeDto } from './employees.dto';

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async getWorkspace(actor: AuthUser) {
    const [employees, departments, schedules] = await Promise.all([
      this.listEmployees(actor, { includeInactive: true }),
      this.listDepartments(),
      this.prisma.workSchedule.findMany({ orderBy: { createdAt: 'asc' } }),
    ]);
    return { employees, departments, schedules };
  }

  async listEmployees(actor: AuthUser, filters: { departmentId?: string; roleCode?: RoleCode; search?: string; includeInactive?: boolean }) {
    const where: any = { deletedAt: null };
    if (!filters.includeInactive) {
      where.isActive = true;
    }

    // Team managers only see their direct reports / managed teams unless they have read_all
    if (actor.roleCode === RoleCode.TEAM_MANAGER) {
      where.OR = [
        { id: actor.id },
        { profile: { managerId: actor.id } },
        { profile: { team: { managerId: actor.id } } },
      ];
    } else if (actor.roleCode === RoleCode.EMPLOYEE) {
      where.id = actor.id;
    }

    if (filters.departmentId) {
      where.profile = { ...(where.profile || {}), departmentId: filters.departmentId };
    }
    if (filters.roleCode) {
      where.role = { code: filters.roleCode };
    }
    if (filters.search) {
      where.AND = [
        {
          OR: [
            { email: { contains: filters.search, mode: 'insensitive' } },
            { profile: { firstName: { contains: filters.search, mode: 'insensitive' } } },
            { profile: { lastName: { contains: filters.search, mode: 'insensitive' } } },
            { profile: { employeeCode: { contains: filters.search, mode: 'insensitive' } } },
          ],
        },
      ];
    }

    const users = await this.prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        isActive: true,
        mfaEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        role: { select: { id: true, code: true, name: true } },
        profile: {
          include: {
            department: true,
            team: true,
            workSchedule: true,
            manager: {
              select: {
                id: true,
                email: true,
                profile: { select: { firstName: true, lastName: true, designation: true } },
              },
            },
          },
        },
      },
    });

    return users;
  }

  async getEmployee(id: string, actor: AuthUser) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        isActive: true,
        mfaEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        deletedAt: true,
        role: { select: { id: true, code: true, name: true } },
        profile: {
          include: {
            department: true,
            team: true,
            workSchedule: true,
            manager: {
              select: {
                id: true,
                email: true,
                profile: { select: { firstName: true, lastName: true, designation: true } },
              },
            },
          },
        },
      },
    });
    if (!user || user.deletedAt) throw new NotFoundException('Employee not found');

    if (actor.roleCode === RoleCode.EMPLOYEE && actor.id !== id) {
      throw new ForbiddenException('Employees can only view their own profile');
    }
    if (actor.roleCode === RoleCode.TEAM_MANAGER && actor.id !== id) {
      const isReport = user.profile?.managerId === actor.id || user.profile?.team?.managerId === actor.id;
      if (!isReport) {
        throw new ForbiddenException('Managers can only view assigned team members');
      }
    }
    return user;
  }

  async createEmployee(dto: CreateEmployeeDto, actor: AuthUser) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    if (dto.roleCode === RoleCode.SUPER_ADMIN && actor.roleCode !== RoleCode.SUPER_ADMIN) {
      throw new ForbiddenException('Only Super Admin can create Super Admin accounts');
    }

    const role = await this.prisma.role.findUnique({ where: { code: dto.roleCode } });
    if (!role) throw new BadRequestException('Invalid roleCode');

    const count = await this.prisma.employeeProfile.count();
    const empCode =
      dto.employeeCode ||
      (dto.employmentType === EmploymentType.INTERN
        ? `AI7-INT-${String(count + 1).padStart(3, '0')}`
        : `AI7-${String(count + 1).padStart(3, '0')}`);

    const defaultSchedule = await this.prisma.workSchedule.findFirst({ where: { isDefault: true } });
    const passwordHash = await bcrypt.hash(dto.password, 10);

    const created = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        roleId: role.id,
        isActive: true,
        profile: {
          create: {
            employeeCode: empCode,
            firstName: dto.firstName.trim(),
            lastName: dto.lastName.trim(),
            phone: dto.phone,
            designation: dto.designation,
            employmentType: dto.employmentType ?? EmploymentType.FULL_TIME,
            employmentStatus: dto.employmentStatus ?? EmploymentStatus.ACTIVE,
            departmentId: dto.departmentId || null,
            teamId: dto.teamId || null,
            managerId: dto.managerId || null,
            workScheduleId: dto.workScheduleId || defaultSchedule?.id || null,
            joiningDate: dto.joiningDate ? new Date(dto.joiningDate) : new Date(),
            onboardingDone: dto.onboardingDone ?? false,
          },
        },
      },
      select: {
        id: true,
        email: true,
        isActive: true,
        role: { select: { id: true, code: true, name: true } },
        profile: { include: { department: true, team: true, workSchedule: true } },
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'EMPLOYEE_CREATED',
      entityType: 'User',
      entityId: created.id,
      metadata: { email, roleCode: dto.roleCode, employeeCode: empCode },
    });

    this.realtime.emitCompanyEvent('employees.updated', { action: 'created', userId: created.id });
    return created;
  }

  async updateEmployee(id: string, dto: UpdateEmployeeDto, actor: AuthUser) {
    const existing = await this.prisma.user.findUnique({
      where: { id },
      include: { role: true, profile: true },
    });
    if (!existing || existing.deletedAt) throw new NotFoundException('Employee not found');

    if (dto.isActive === false && id === actor.id) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    if (dto.roleCode && actor.roleCode !== RoleCode.SUPER_ADMIN && dto.roleCode === RoleCode.SUPER_ADMIN) {
      throw new ForbiddenException('Only Super Admin can assign Super Admin role');
    }

    let nextRoleId = existing.roleId;
    if (dto.roleCode) {
      const role = await this.prisma.role.findUnique({ where: { code: dto.roleCode } });
      if (!role) throw new BadRequestException('Invalid roleCode');
      nextRoleId = role.id;
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        roleId: nextRoleId,
        isActive: dto.isActive !== undefined ? dto.isActive : existing.isActive,
        profile: {
          update: {
            firstName: dto.firstName ?? existing.profile?.firstName,
            lastName: dto.lastName ?? existing.profile?.lastName,
            phone: dto.phone !== undefined ? dto.phone : existing.profile?.phone,
            designation: dto.designation ?? existing.profile?.designation,
            employmentType: dto.employmentType ?? existing.profile?.employmentType,
            employmentStatus: dto.employmentStatus ?? existing.profile?.employmentStatus,
            departmentId: dto.departmentId !== undefined ? dto.departmentId : existing.profile?.departmentId,
            teamId: dto.teamId !== undefined ? dto.teamId : existing.profile?.teamId,
            managerId: dto.managerId !== undefined ? dto.managerId : existing.profile?.managerId,
            workScheduleId: dto.workScheduleId !== undefined ? dto.workScheduleId : existing.profile?.workScheduleId,
            joiningDate: dto.joiningDate ? new Date(dto.joiningDate) : existing.profile?.joiningDate,
            onboardingDone: dto.onboardingDone !== undefined ? dto.onboardingDone : existing.profile?.onboardingDone,
            onboardingNotes: dto.onboardingNotes !== undefined ? dto.onboardingNotes : existing.profile?.onboardingNotes,
            emergencyContact: dto.emergencyContact !== undefined ? dto.emergencyContact : existing.profile?.emergencyContact,
            address: dto.address !== undefined ? dto.address : existing.profile?.address,
          },
        },
      },
      select: {
        id: true,
        email: true,
        isActive: true,
        role: { select: { id: true, code: true, name: true } },
        profile: { include: { department: true, team: true, workSchedule: true } },
      },
    });

    if (dto.isActive === false) {
      await this.prisma.userSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    invalidateCachedUser(id);

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'EMPLOYEE_UPDATED',
      entityType: 'User',
      entityId: id,
      metadata: dto,
    });

    this.realtime.emitCompanyEvent('employees.updated', { action: 'updated', userId: id });
    return updated;
  }

  async uploadProfilePhoto(id: string, file: Express.Multer.File, actor: AuthUser) {
    if (actor.roleCode === RoleCode.EMPLOYEE && actor.id !== id) {
      throw new ForbiddenException('Cannot update another employee photo');
    }
    const attachment = await this.storage.uploadFile({
      file,
      uploadedById: actor.id,
      folder: 'avatars',
    });
    await this.prisma.employeeProfile.update({
      where: { userId: id },
      data: { photoUrl: attachment.url },
    });
    return { photoUrl: attachment.url };
  }

  // Departments & Teams
  listDepartments() {
    return this.prisma.department.findMany({
      where: { deletedAt: null },
      include: {
        teams: { where: { deletedAt: null }, include: { manager: { select: { id: true, email: true, profile: true } } } },
        _count: { select: { employees: true } },
      },
      orderBy: { name: 'asc' },
    });
  }

  async createDepartment(dto: CreateDepartmentDto, actor: AuthUser) {
    const dept = await this.prisma.department.create({
      data: {
        name: dto.name.trim(),
        code: dto.code.trim().toUpperCase(),
        description: dto.description,
        headUserId: dto.headUserId || null,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'DEPARTMENT_CREATED',
      entityType: 'Department',
      entityId: dept.id,
      metadata: dto,
    });
    return dept;
  }

  async createTeam(dto: CreateTeamDto, actor: AuthUser) {
    const team = await this.prisma.team.create({
      data: {
        name: dto.name.trim(),
        departmentId: dto.departmentId,
        managerId: dto.managerId || null,
        description: dto.description,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'TEAM_CREATED',
      entityType: 'Team',
      entityId: team.id,
      metadata: dto,
    });
    return team;
  }

  // Roles & Permissions
  listRolesAndPermissions() {
    return Promise.all([
      this.prisma.role.findMany({
        include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } },
        orderBy: { code: 'asc' },
      }),
      this.prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { key: 'asc' }] }),
    ]).then(([roles, permissions]) => ({ roles, permissions }));
  }

  async updateRolePermissions(roleId: string, permissionKeys: string[], actor: AuthUser) {
    const role = await this.prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new NotFoundException('Role not found');
    const perms = await this.prisma.permission.findMany({
      where: { key: { in: permissionKeys } },
    });
    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { roleId } }),
      this.prisma.rolePermission.createMany({
        data: perms.map((p) => ({ roleId, permissionId: p.id })),
      }),
    ]);
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'ROLE_PERMISSIONS_UPDATED',
      entityType: 'Role',
      entityId: roleId,
      metadata: { permissionKeys },
    });
    return { roleId, assignedPermissions: perms.map((p) => p.key) };
  }
}
