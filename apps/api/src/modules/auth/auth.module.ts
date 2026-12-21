import { HospitalController } from './hospital.controller';
import { SecurityService } from './security.service';
import { StaffService } from './staff.service';
import { DeliveryService } from './delivery.service';
import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './jwt.strategy';

@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
  controllers: [AuthController,HospitalController],
  providers: [SecurityService, StaffService, DeliveryService,AuthService, JwtStrategy],
  exports: [AuthService],
})
export class AuthModule {}
