import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { RealtimeGateway } from './realtime.gateway';
import { OutboxService } from '../outbox/outbox.service';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_ACCESS_SECRET') || 'dev-access-secret-change-me',
        signOptions: { expiresIn: '15m' },
      }),
    }),
  ],
  providers: [RealtimeGateway, OutboxService],
  exports: [RealtimeGateway, OutboxService, JwtModule],
})
export class RealtimeModule {}
