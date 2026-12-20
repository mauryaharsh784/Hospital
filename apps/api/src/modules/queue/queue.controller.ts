import { requireAnyPermission } from '../../common/decorators/auth.decorators';
import { Controller, Get, Post, Patch, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { IsString, IsOptional, IsBoolean, IsEnum } from 'class-validator';
import { TokenPriority, TokenStatus, VisitType } from '@prisma/client';
import { QueueService } from './queue.service';
import { CurrentUser, AuthenticatedUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { PERMISSIONS } from '@niramaya/shared';

class BookAppointmentDto {
  @IsOptional() @IsString() patientId?: string;
  @IsString() doctorId: string;
  @IsString() scheduledDate: string;
  @IsString() slotTime: string;
  @IsOptional() @IsEnum(VisitType) visitType?: VisitType;
  @IsOptional() @IsString() chiefComplaint?: string;
}

class CheckInDto {
  @IsOptional() @IsEnum(TokenPriority) priority?: TokenPriority;
}

class TokenStatusDto {
  @IsEnum(TokenStatus) status: TokenStatus;
}

class CancelDto {
  @IsOptional() @IsString() reason?: string;
}

class BreakDto {
  @IsBoolean() onBreak: boolean;
}

@ApiTags('Appointments & Queue')
@ApiBearerAuth()
@Controller('queue')
export class QueueController {
  constructor(private readonly service: QueueService) {}

  @Get('appointments')
  listAppointments(
    @Query('date') date: string | undefined,
    @Query('doctorId') doctorId: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.role !== 'PATIENT') requireAnyPermission(user, PERMISSIONS.WORKSPACE_CLINICAL);
    return this.service.listAppointments(date, doctorId, user);
  }

  @Post('appointments')
  book(@Body() dto: BookAppointmentDto, @CurrentUser() user: AuthenticatedUser) {
    if (user.role !== 'PATIENT') requireAnyPermission(user, PERMISSIONS.APPOINTMENTS_MANAGE);
    return this.service.bookAppointment(dto, user);
  }

  @RequirePermissions(PERMISSIONS.QUEUE_MANAGE)
  @Post('appointments/:id/check-in')
  checkIn(@Param('id') id: string, @Body() dto: CheckInDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.checkIn(id, dto.priority || TokenPriority.NORMAL, user);
  }

  @Post('appointments/:id/cancel')
  cancel(@Param('id') id: string, @Body() dto: CancelDto, @CurrentUser() user: AuthenticatedUser) {
    if (user.role !== 'PATIENT') requireAnyPermission(user, PERMISSIONS.APPOINTMENTS_MANAGE);
    return this.service.cancelAppointment(id, dto.reason || 'Cancelled', user);
  }

  @RequirePermissions(PERMISSIONS.QUEUE_MANAGE)
  @Patch('tokens/:id/status')
  updateTokenStatus(
    @Param('id') id: string,
    @Body() dto: TokenStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.updateTokenStatus(id, dto.status, user);
  }

  @RequirePermissions(PERMISSIONS.QUEUE_MANAGE)
  @Patch('doctors/:id/break')
  toggleBreak(@Param('id') id: string, @Body() dto: BreakDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.toggleDoctorBreak(id, dto.onBreak, user);
  }

  @RequirePermissions(PERMISSIONS.WORKSPACE_CLINICAL)
  @Get('stats/clinical')
  clinicalStats(@CurrentUser() user: AuthenticatedUser, @Query('date') date?: string, @Query('doctorId') doctorId?: string) {
    return this.service.getClinicalDashboardStats(date, user.role === 'DOCTOR' ? user.doctorId || '__none__' : doctorId);
  }
}
