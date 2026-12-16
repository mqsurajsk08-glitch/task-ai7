import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { RealtimeGateway } from './realtime.gateway';

class NoopRealtimeGateway {
  emitToUser() {}
  emitToRole() {}
  emitCompanyEvent() {}
}

const isServerless = Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL);

@Global()
@Module({
  imports: isServerless ? [] : [JwtModule.register({})],
  providers: [
    isServerless
      ? { provide: RealtimeGateway, useClass: NoopRealtimeGateway }
      : RealtimeGateway,
  ],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
