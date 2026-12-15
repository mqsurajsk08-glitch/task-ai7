import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { NotificationType, RoleCode } from '@prisma/client';
import { Roles } from '../common/decorators/auth.decorators';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List current user notifications' })
  list(@CurrentUser() user: AuthUser, @Query('unreadOnly') unreadOnly?: string) {
    return this.notificationsService.listForUser(user.id, unreadOnly === 'true');
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark notification as read' })
  markRead(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.notificationsService.markRead(id, user.id);
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Mark all notifications as read' })
  markAllRead(@CurrentUser() user: AuthUser) {
    return this.notificationsService.markAllRead(user.id);
  }

  @Post('device-token')
  @ApiOperation({ summary: 'Register FCM device token for push notifications' })
  registerDeviceToken(
    @CurrentUser() user: AuthUser,
    @Body() body: { token: string; platform: string },
  ) {
    return this.notificationsService.registerDeviceToken(user.id, body.token, body.platform || 'android');
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Get notification preferences' })
  getPreferences(@CurrentUser() user: AuthUser) {
    return this.notificationsService.getPreferences(user.id);
  }

  @Put('preferences')
  @ApiOperation({ summary: 'Update notification preferences' })
  updatePreferences(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      items: Array<{ notificationType: NotificationType; inAppEnabled: boolean; pushEnabled: boolean }>;
    },
  ) {
    return this.notificationsService.updatePreferences(user.id, body.items || []);
  }

  @Post('announcements')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.HR_ADMIN, RoleCode.TEAM_MANAGER)
  @ApiOperation({ summary: 'Send manager or company announcement' })
  announce(
    @CurrentUser() user: AuthUser,
    @Body() body: { title: string; message: string; targetUserIds?: string[] },
  ) {
    return this.notificationsService.broadcastAnnouncement(body.title, body.message, user, body.targetUserIds);
  }
}
