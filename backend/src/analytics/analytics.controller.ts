import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { AnalyticsService } from './analytics.service';

@ApiTags('Dashboard Analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Get real-time dashboard overview KPIs and chart data calculated from PostgreSQL' })
  getOverview(@CurrentUser() user: AuthUser, @Query('refresh') refresh?: string) {
    return this.analyticsService.getOverview(user, refresh === '1' || refresh === 'true');
  }

  @Get('mobile-home')
  @ApiOperation({ summary: 'Get mobile home screen summary for authenticated user' })
  getMobileHome(@CurrentUser() user: AuthUser) {
    return this.analyticsService.getMobileHome(user);
  }
}
