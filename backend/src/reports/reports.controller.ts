import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReportStatus, RoleCode } from '@prisma/client';
import { Response } from 'express';
import { RequirePermissions, Roles } from '../common/decorators/auth.decorators';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ReviewDailyReportDto, SaveDailyReportDto } from './reports.dto';
import { ReportsService } from './reports.service';

@ApiTags('Daily Reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Post()
  @ApiOperation({ summary: 'Save draft or submit daily work report' })
  saveOrSubmit(@CurrentUser() user: AuthUser, @Body() dto: SaveDailyReportDto) {
    return this.reportsService.saveOrSubmit(user, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List daily reports scoped by role' })
  list(
    @CurrentUser() user: AuthUser,
    @Query('date') date?: string,
    @Query('userId') userId?: string,
    @Query('status') status?: ReportStatus,
  ) {
    return this.reportsService.listReports(user, { date, userId, status });
  }

  @Post(':id/review')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN, RoleCode.TEAM_MANAGER)
  @RequirePermissions('reports.approve')
  @ApiOperation({ summary: 'Approve or request corrections on a daily report' })
  review(@Param('id') id: string, @Body() dto: ReviewDailyReportDto, @CurrentUser() user: AuthUser) {
    return this.reportsService.reviewReport(id, dto, user);
  }

  @Get('export')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN, RoleCode.TEAM_MANAGER)
  @ApiOperation({ summary: 'Export daily reports as CSV' })
  async exportCsv(@CurrentUser() user: AuthUser, @Query('date') date: string | undefined, @Res() res: Response) {
    const csv = await this.reportsService.exportCsv(date, user);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="daily-reports-${date || 'all'}.csv"`);
    res.send(csv);
  }
}
