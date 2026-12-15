import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  cors: { origin: '*' },
  namespace: '/ws',
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(private readonly jwtService: JwtService) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        (client.handshake.auth?.token as string) ||
        (client.handshake.headers?.authorization as string)?.replace(/^Bearer\s+/i, '');

      if (!token) {
        client.disconnect();
        return;
      }

      const payload = await this.jwtService.verifyAsync(token, {
        secret: process.env.JWT_ACCESS_SECRET || 'ai7-task-access-secret-key-production-change-me-123456',
      });

      client.data.userId = payload.sub;
      client.data.roleCode = payload.roleCode;
      client.join(`user:${payload.sub}`);
      client.join(`role:${payload.roleCode}`);
      client.join('company:all');
      this.logger.debug(`WS connected: ${payload.email} (${payload.roleCode})`);
    } catch {
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    if (client.data?.userId) {
      this.logger.debug(`WS disconnected: ${client.data.userId}`);
    }
  }

  emitToUser(userId: string, event: string, data: any) {
    if (!this.server) return;
    this.server.to(`user:${userId}`).emit(event, { event, data, timestamp: new Date().toISOString() });
  }

  emitToRole(roleCode: string, event: string, data: any) {
    if (!this.server) return;
    this.server.to(`role:${roleCode}`).emit(event, { event, data, timestamp: new Date().toISOString() });
  }

  emitCompanyEvent(event: string, data: any) {
    if (!this.server) return;
    this.server.to('company:all').emit(event, { event, data, timestamp: new Date().toISOString() });
  }
}
