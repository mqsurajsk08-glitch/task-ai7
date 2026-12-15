import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LeadStatus } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateLeadActivityDto, CreateLeadDto, UpdateLeadDto } from './crm.dto';
import { CrmService } from './crm.service';

@ApiTags('Sales CRM')
@ApiBearerAuth()
@Controller('crm')
export class CrmController {
  constructor(private readonly crmService: CrmService) {}

  @Get('workspace')
  @ApiOperation({ summary: 'Combined CRM leads and pipeline analytics in 1 call' })
  async workspace(@CurrentUser() user: AuthUser) {
    const [leads, analytics] = await Promise.all([
      this.crmService.listLeads(user, {}),
      this.crmService.getAnalytics(user),
    ]);
    return { leads, analytics };
  }

  @Get('leads')
  @ApiOperation({ summary: 'List sales leads scoped by role' })
  listLeads(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: LeadStatus,
    @Query('search') search?: string,
    @Query('assignedUserId') assignedUserId?: string,
  ) {
    return this.crmService.listLeads(user, { status, search, assignedUserId });
  }

  @Get('leads/duplicates')
  @ApiOperation({ summary: 'Check for potential duplicate leads by phone or email' })
  checkDuplicates(@Query('contactNumber') contactNumber?: string, @Query('email') email?: string) {
    return this.crmService.detectDuplicate(contactNumber, email);
  }

  @Get('analytics')
  @ApiOperation({ summary: 'Get sales pipeline and conversion analytics' })
  analytics(@CurrentUser() user: AuthUser) {
    return this.crmService.getAnalytics(user);
  }

  @Get('leads/:id')
  @ApiOperation({ summary: 'Get lead details and activity timeline' })
  getLead(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.crmService.getLead(id, user);
  }

  @Post('leads')
  @ApiOperation({ summary: 'Create a new sales lead with duplicate detection' })
  createLead(@Body() dto: CreateLeadDto, @CurrentUser() user: AuthUser) {
    return this.crmService.createLead(dto, user);
  }

  @Patch('leads/:id')
  @ApiOperation({ summary: 'Update lead details, status, or assignment' })
  updateLead(@Param('id') id: string, @Body() dto: UpdateLeadDto, @CurrentUser() user: AuthUser) {
    return this.crmService.updateLead(id, dto, user);
  }

  @Post('leads/:id/activities')
  @ApiOperation({ summary: 'Log call, meeting, follow-up, or interaction note on a lead' })
  addActivity(@Param('id') id: string, @Body() dto: CreateLeadActivityDto, @CurrentUser() user: AuthUser) {
    return this.crmService.addActivity(id, dto, user);
  }
}
