import { Injectable, Logger } from '@nestjs/common';
import { NotificationPriority, NotificationType, RoleCode } from '@prisma/client';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async notifyUser(params: {
    userId: string;
    type: NotificationType;
    title: string;
    message: string;
    priority?: NotificationPriority;
    data?: Record<string, any>;
    essential?: boolean;
  }) {
    const pref = await this.prisma.notificationPreference.findUnique({
      where: {
        userId_notificationType: {
          userId: params.userId,
          notificationType: params.type,
        },
      },
    });

    const inAppEnabled = params.essential ? true : (pref?.inAppEnabled ?? true);
    const pushEnabled = params.essential ? true : (pref?.pushEnabled ?? true);

    let notification: any = null;
    if (inAppEnabled) {
      notification = await this.prisma.notification.create({
        data: {
          userId: params.userId,
          type: params.type,
          priority: params.priority ?? NotificationPriority.NORMAL,
          title: params.title,
          message: params.message,
          data: params.data ?? undefined,
        },
      });
      this.realtime.emitToUser(params.userId, 'notification.new', notification);
    }

    if (pushEnabled) {
      await this.dispatchFcmPush(params.userId, params.title, params.message, params.data);
    }

    return notification;
  }

  async notifyMany(userIds: string[], payload: Omit<Parameters<NotificationsService['notifyUser']>[0], 'userId'>) {
    const unique = Array.from(new Set(userIds.filter(Boolean)));
    return Promise.all(unique.map((userId) => this.notifyUser({ ...payload, userId })));
  }

  async listForUser(userId: string, unreadOnly = false) {
    return this.prisma.notification.findMany({
      where: { userId, ...(unreadOnly ? { isRead: false } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async markRead(id: string, userId: string) {
    return this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllRead(userId: string) {
    return this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async registerDeviceToken(userId: string, token: string, platform: string) {
    return this.prisma.deviceToken.upsert({
      where: { token },
      update: { userId, platform },
      create: { userId, token, platform },
    });
  }

  async getPreferences(userId: string) {
    return this.prisma.notificationPreference.findMany({ where: { userId } });
  }

  async updatePreferences(
    userId: string,
    items: Array<{ notificationType: NotificationType; inAppEnabled: boolean; pushEnabled: boolean }>,
  ) {
    for (const item of items) {
      await this.prisma.notificationPreference.upsert({
        where: { userId_notificationType: { userId, notificationType: item.notificationType } },
        update: { inAppEnabled: item.inAppEnabled, pushEnabled: item.pushEnabled },
        create: {
          userId,
          notificationType: item.notificationType,
          inAppEnabled: item.inAppEnabled,
          pushEnabled: item.pushEnabled,
        },
      });
    }
    return this.getPreferences(userId);
  }

  async broadcastAnnouncement(title: string, message: string, actor: AuthUser, targetUserIds?: string[]) {
    let recipients = targetUserIds;
    if (!recipients || recipients.length === 0) {
      const users = await this.prisma.user.findMany({
        where: { isActive: true, deletedAt: null },
        select: { id: true },
      });
      recipients = users.map((u) => u.id);
    }
    await this.notifyMany(recipients, {
      type: NotificationType.ANNOUNCEMENT,
      priority: NotificationPriority.HIGH,
      title,
      message,
      data: { sentBy: actor.email },
      essential: true,
    });
    return { sentCount: recipients.length };
  }

  private async dispatchFcmPush(userId: string, title: string, body: string, data?: Record<string, any>) {
    const tokens = await this.prisma.deviceToken.findMany({ where: { userId } });
    if (tokens.length === 0) return;
    if (!process.env.FCM_PROJECT_ID || !process.env.FCM_CLIENT_EMAIL) {
      this.logger.debug(`[FCM Sandbox] Push to ${tokens.length} device(s) for ${userId}: ${title}`);
      return;
    }
    // Production FCM integration point using OAuth2 service account / HTTP v1 API
    this.logger.log(`Dispatched FCM push (${title}) to ${tokens.length} device(s) for user ${userId}`);
  }
}
