import { Body, Controller, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequestStatus, RoleCode } from '@prisma/client';
import { Response } from 'express';
import { RequirePermissions, Roles } from '../common/decorators/auth.decorators';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { formatIstDateString } from '../common/utils/timezone.util';
import {
  CheckInOutDto,
  CreateAttendanceCorrectionDto,
  CreateLeaveRequestDto,
  ReviewRequestDto,
} from './attendance.dto';
import { AttendanceService } from './attendance.service';

@ApiTags('Attendance, Breaks & Leaves')
@ApiBearerAuth()
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get('workspace')
  @ApiOperation({ summary: 'Combined attendance, today, leaves, corrections, and departments in 1 call' })
  workspace(@CurrentUser() user: AuthUser) {
    return this.attendanceService.getWorkspace(user);
  }

  @Get('today')
  @ApiOperation({ summary: 'Get current user attendance for today (IST) and office geofence' })
  getToday(@CurrentUser() user: AuthUser) {
    return this.attendanceService.getToday(user.id);
  }

  @Post('check-in')
  @ApiOperation({ summary: 'Check in with optional GPS geofence verification' })
  checkIn(@CurrentUser() user: AuthUser, @Body() dto: CheckInOutDto) {
    return this.attendanceService.checkIn(user, dto);
  }

  @Post('check-out')
  @ApiOperation({ summary: 'Check out and calculate total work minutes' })
  checkOut(@CurrentUser() user: AuthUser, @Body() dto: CheckInOutDto) {
    return this.attendanceService.checkOut(user, dto);
  }

  @Post('break/start')
  @ApiOperation({ summary: 'Start break' })
  startBreak(@CurrentUser() user: AuthUser) {
    return this.attendanceService.startBreak(user);
  }

  @Post('break/end')
  @ApiOperation({ summary: 'End break and record break duration' })
  endBreak(@CurrentUser() user: AuthUser) {
    return this.attendanceService.endBreak(user);
  }

  @Get()
  @ApiOperation({ summary: 'List attendance records scoped by role' })
  list(
    @CurrentUser() user: AuthUser,
    @Query('date') date?: string,
    @Query('month') month?: string,
    @Query('userId') userId?: string,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.attendanceService.listAttendance(user, { date, month, userId, departmentId });
  }

  @Get('summary')
  @ApiOperation({ summary: 'Monthly attendance summary for an employee' })
  summary(
    @CurrentUser() user: AuthUser,
    @Query('month') month?: string,
    @Query('userId') userId?: string,
  ) {
    const targetMonth = month || formatIstDateString().slice(0, 7);
    return this.attendanceService.getMonthlySummary(userId || user.id, targetMonth, user);
  }

  @Get('export')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN, RoleCode.TEAM_MANAGER)
  @ApiOperation({ summary: 'Export monthly attendance report as CSV' })
  async exportCsv(@CurrentUser() user: AuthUser, @Query('month') month: string, @Res() res: Response) {
    const targetMonth = month || formatIstDateString().slice(0, 7);
    const csv = await this.attendanceService.exportMonthlyCsv(targetMonth, user);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="attendance-${targetMonth}.csv"`);
    res.send(csv);
  }

  @Post('leaves')
  @ApiOperation({ summary: 'Submit leave request' })
  createLeave(@CurrentUser() user: AuthUser, @Body() dto: CreateLeaveRequestDto) {
    return this.attendanceService.createLeaveRequest(user, dto);
  }

  @Get('leaves')
  @ApiOperation({ summary: 'List leave requests' })
  listLeaves(@CurrentUser() user: AuthUser, @Query('status') status?: RequestStatus) {
    return this.attendanceService.listLeaveRequests(user, status);
  }

  @Patch('leaves/:id/review')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN, RoleCode.TEAM_MANAGER)
  @RequirePermissions('attendance.approve')
  @ApiOperation({ summary: 'Approve or reject leave request' })
  reviewLeave(@Param('id') id: string, @Body() dto: ReviewRequestDto, @CurrentUser() user: AuthUser) {
    return this.attendanceService.reviewLeaveRequest(id, dto, user);
  }

  @Post('corrections')
  @ApiOperation({ summary: 'Submit attendance correction request' })
  createCorrection(@CurrentUser() user: AuthUser, @Body() dto: CreateAttendanceCorrectionDto) {
    return this.attendanceService.createCorrectionRequest(user, dto);
  }

  @Get('corrections')
  @ApiOperation({ summary: 'List attendance correction requests' })
  listCorrections(@CurrentUser() user: AuthUser, @Query('status') status?: RequestStatus) {
    return this.attendanceService.listCorrectionRequests(user, status);
  }

  @Patch('corrections/:id/review')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN, RoleCode.TEAM_MANAGER)
  @RequirePermissions('attendance.approve')
  @ApiOperation({ summary: 'Approve or reject attendance correction request' })
  reviewCorrection(@Param('id') id: string, @Body() dto: ReviewRequestDto, @CurrentUser() user: AuthUser) {
    return this.attendanceService.reviewCorrectionRequest(id, dto, user);
  }
}
