import { Body, Controller, Get, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@prisma/client';
import { Roles } from '../common/decorators/auth.decorators';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { CreatePerformanceReviewDto, UpsertPerformanceConfigDto } from './performance.dto';
import { PerformanceService } from './performance.service';

@ApiTags('Performance & Analytics')
@ApiBearerAuth()
@Controller('performance')
export class PerformanceController {
  constructor(private readonly performanceService: PerformanceService) {}

  @Get('workspace')
  @ApiOperation({ summary: 'Combined personal, team performance, and configurations in 1 call' })
  async workspace(@CurrentUser() user: AuthUser, @Query('month') month?: string) {
    const [me, team, configurations] = await Promise.all([
      this.performanceService.getMyPerformance(user.id),
      this.performanceService.getTeamPerformance(user, month),
      this.performanceService.listConfigurations(),
    ]);
    return { me, team, configurations };
  }

  @Get('me')
  @ApiOperation({ summary: 'Get personal daily, weekly, and monthly performance scores' })
  myPerformance(@CurrentUser() user: AuthUser) {
    return this.performanceService.getMyPerformance(user.id);
  }

  @Get('team')
  @ApiOperation({ summary: 'Get team or company performance comparison' })
  teamPerformance(@CurrentUser() user: AuthUser, @Query('month') month?: string) {
    return this.performanceService.getTeamPerformance(user, month);
  }

  @Post('reviews')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN, RoleCode.TEAM_MANAGER)
  @ApiOperation({ summary: 'Submit manager performance evaluation & feedback' })
  submitReview(@Body() dto: CreatePerformanceReviewDto, @CurrentUser() user: AuthUser) {
    return this.performanceService.submitReview(dto, user);
  }

  @Get('configurations')
  @ApiOperation({ summary: 'List performance scoring weight configurations' })
  listConfigs() {
    return this.performanceService.listConfigurations();
  }

  @Put('configurations')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN)
  @ApiOperation({ summary: 'Create or update performance scoring configuration' })
  upsertConfig(@Body() dto: UpsertPerformanceConfigDto, @CurrentUser() user: AuthUser) {
    return this.performanceService.upsertConfiguration(dto, user);
  }
}
