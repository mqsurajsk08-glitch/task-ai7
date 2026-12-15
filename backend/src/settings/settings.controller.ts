import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@prisma/client';
import { RequirePermissions, Roles } from '../common/decorators/auth.decorators';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { SettingsService } from './settings.service';

@ApiTags('Settings, Schedules & Holidays')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('workspace')
  @ApiOperation({ summary: 'Combined company settings, schedules, and holidays in 1 call' })
  async workspace() {
    const [company, schedules, holidays] = await Promise.all([
      this.settingsService.getCompanySettings(),
      this.settingsService.listWorkSchedules(),
      this.settingsService.listHolidays(),
    ]);
    return { company, schedules, holidays };
  }

  @Get('company')
  @ApiOperation({ summary: 'Get company configuration' })
  getCompanySettings() {
    return this.settingsService.getCompanySettings();
  }

  @Patch('company')
  @Roles(RoleCode.SUPER_ADMIN)
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Update company settings (Super Admin only)' })
  updateCompanySettings(@Body() dto: any, @CurrentUser() user: AuthUser) {
    return this.settingsService.updateCompanySettings(dto, user);
  }

  @Get('schedules')
  @ApiOperation({ summary: 'List work schedules' })
  listSchedules() {
    return this.settingsService.listWorkSchedules();
  }

  @Post('schedules')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN)
  @ApiOperation({ summary: 'Create work schedule' })
  createSchedule(@Body() dto: any, @CurrentUser() user: AuthUser) {
    return this.settingsService.createWorkSchedule(dto, user);
  }

  @Get('holidays')
  @ApiOperation({ summary: 'List company holidays' })
  listHolidays() {
    return this.settingsService.listHolidays();
  }

  @Post('holidays')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN)
  @ApiOperation({ summary: 'Add company holiday' })
  createHoliday(@Body() dto: any, @CurrentUser() user: AuthUser) {
    return this.settingsService.createHoliday(dto, user);
  }

  @Delete('holidays/:id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN)
  @ApiOperation({ summary: 'Remove company holiday' })
  deleteHoliday(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.settingsService.deleteHoliday(id, user);
  }
}
