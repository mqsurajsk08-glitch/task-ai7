import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@prisma/client';
import { memoryStorage } from 'multer';
import { RequirePermissions, Roles } from '../common/decorators/auth.decorators';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateDepartmentDto, CreateEmployeeDto, CreateTeamDto, UpdateEmployeeDto } from './employees.dto';
import { EmployeesService } from './employees.service';

@ApiTags('Employees, Departments & Roles')
@ApiBearerAuth()
@Controller()
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get('employees/workspace')
  @ApiOperation({ summary: 'Combined employees, departments, and schedules payload in 1 call' })
  workspace(@CurrentUser() user: AuthUser) {
    return this.employeesService.getWorkspace(user);
  }

  @Get('employees')
  @ApiOperation({ summary: 'List employees scoped by caller role' })
  listEmployees(
    @CurrentUser() user: AuthUser,
    @Query('departmentId') departmentId?: string,
    @Query('roleCode') roleCode?: RoleCode,
    @Query('search') search?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.employeesService.listEmployees(user, {
      departmentId,
      roleCode,
      search,
      includeInactive: includeInactive === 'true',
    });
  }

  @Get('employees/:id')
  @ApiOperation({ summary: 'Get employee details' })
  getEmployee(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.employeesService.getEmployee(id, user);
  }

  @Post('employees')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN)
  @RequirePermissions('employees.create')
  @ApiOperation({ summary: 'Create new employee or intern account' })
  createEmployee(@Body() dto: CreateEmployeeDto, @CurrentUser() user: AuthUser) {
    return this.employeesService.createEmployee(dto, user);
  }

  @Patch('employees/:id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN)
  @RequirePermissions('employees.update')
  @ApiOperation({ summary: 'Update employee profile, department, schedule, role, or activation status' })
  updateEmployee(@Param('id') id: string, @Body() dto: UpdateEmployeeDto, @CurrentUser() user: AuthUser) {
    return this.employeesService.updateEmployee(id, dto, user);
  }

  @Post('employees/:id/photo')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  @ApiOperation({ summary: 'Upload profile photo' })
  uploadPhoto(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthUser,
  ) {
    if (!file) throw new BadRequestException('Photo file is required');
    return this.employeesService.uploadProfilePhoto(id, file, user);
  }

  @Get('departments')
  @ApiOperation({ summary: 'List all departments and teams' })
  listDepartments() {
    return this.employeesService.listDepartments();
  }

  @Post('departments')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN)
  @RequirePermissions('departments.manage')
  @ApiOperation({ summary: 'Create a department' })
  createDepartment(@Body() dto: CreateDepartmentDto, @CurrentUser() user: AuthUser) {
    return this.employeesService.createDepartment(dto, user);
  }

  @Post('teams')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN)
  @RequirePermissions('departments.manage')
  @ApiOperation({ summary: 'Create a team under a department' })
  createTeam(@Body() dto: CreateTeamDto, @CurrentUser() user: AuthUser) {
    return this.employeesService.createTeam(dto, user);
  }

  @Get('roles')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN)
  @ApiOperation({ summary: 'List system roles and permissions' })
  listRoles() {
    return this.employeesService.listRolesAndPermissions();
  }

  @Put('roles/:roleId/permissions')
  @Roles(RoleCode.SUPER_ADMIN)
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Update permissions assigned to a role (Super Admin only)' })
  updateRolePermissions(
    @Param('roleId') roleId: string,
    @Body() body: { permissionKeys: string[] },
    @CurrentUser() user: AuthUser,
  ) {
    return this.employeesService.updateRolePermissions(roleId, body.permissionKeys || [], user);
  }
}
