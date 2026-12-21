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
      useFactory: (config: ConfigService) => {
        const key=config.getOrThrow<string>('JWT_ACCESS_SECRET');
        if(key.length<32||key.startsWith('replace_with_'))throw new Error('Configure a private JWT_ACCESS_SECRET of at least 32 characters');
        return {
        secret: key,
        signOptions: { expiresIn: '15m' },
      }},
    }),
  ],
  providers: [RealtimeGateway, OutboxService],
  exports: [RealtimeGateway, OutboxService, JwtModule],
})
export class RealtimeModule {}
