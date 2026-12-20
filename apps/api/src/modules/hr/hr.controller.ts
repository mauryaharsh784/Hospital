import { Controller, Get, Post, Patch, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { IsString, IsOptional, IsEnum, IsObject } from 'class-validator';
import { AttendanceAction, LeaveStatus, PayrollStatus } from '@prisma/client';
import { HrService } from './hr.service';
import { CurrentUser, AuthenticatedUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { PERMISSIONS } from '@niramaya/shared';
import { QrChallengePayload } from '../../common/utils/crypto.util';

class ShiftDto {
  @IsString() shiftId: string;
}

class PunchQrDto {
  @IsObject()
  challenge: QrChallengePayload;
  @IsEnum(AttendanceAction) action: AttendanceAction;
  @IsOptional() @IsString() deviceId?: string;
}

class CorrectionDto {
  @IsString() employeeId: string;
  @IsString() workDate: string;
  @IsEnum(AttendanceAction) action: AttendanceAction;
  @IsString() reason: string;
}

class LeaveDto {
  @IsString() leaveType: string;
  @IsString() startDate: string;
  @IsString() endDate: string;
  @IsString() reason: string;
}

@ApiTags('HR, Payroll & Dynamic QR Attendance')
@ApiBearerAuth()
@Controller('hr')
export class HrController {
  constructor(private readonly service: HrService) {}

  @RequirePermissions(PERMISSIONS.HR_EMPLOYEES)
  @Get('shifts')
  shifts() { return this.service.shifts(); }

  @RequirePermissions(PERMISSIONS.HR_EMPLOYEES)
  @Patch('employees/:id/shift')
  assign(@Param('id') id:string, @Body() dto:ShiftDto, @CurrentUser() actor:AuthenticatedUser) {
    return this.service.assignShift(id,dto.shiftId,actor);
  }

  @RequirePermissions(PERMISSIONS.HR_EMPLOYEES)
  @Get('employees')
  employees() {
    return this.service.listEmployees();
  }

  @RequirePermissions(PERMISSIONS.ATTENDANCE_CORRECT)
  @Post('attendance/challenge')
  challenge(@Body() body: { stationId?: string }) {
    return this.service.issueQrChallenge(body?.stationId || 'MAIN-RECEPTION-STATION');
  }

  @RequirePermissions(PERMISSIONS.ATTENDANCE_QR)
  @Post('attendance/punch')
  punch(@Body() dto: PunchQrDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.punchWithQr(dto.challenge, dto.action, dto.deviceId, user);
  }

  @RequirePermissions(PERMISSIONS.ATTENDANCE_CORRECT)
  @Post('attendance/correct')
  correct(@Body() dto: CorrectionDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.manualCorrection(dto, user);
  }

  @RequirePermissions(PERMISSIONS.ATTENDANCE_QR)
  @Get('attendance')
  attendance(@CurrentUser() user: AuthenticatedUser, @Query('workDate') workDate?: string) {
    return this.service.listAttendance(user, workDate);
  }

  @Get('leaves')
  leaves(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listLeaves(user);
  }

  @Post('leaves')
  requestLeave(@Body() dto: LeaveDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.requestLeave(dto, user);
  }

  @RequirePermissions(PERMISSIONS.HR_EMPLOYEES)
  @Patch('leaves/:id')
  decideLeave(
    @Param('id') id: string,
    @Body() body: { status: LeaveStatus },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.decideLeave(id, body.status, user);
  }

  @RequirePermissions(PERMISSIONS.PAYROLL_MANAGE)
  @Get('payroll')
  payroll(@Query('periodMonth') periodMonth?: string) {
    return this.service.listPayroll(periodMonth);
  }

  @RequirePermissions(PERMISSIONS.PAYROLL_MANAGE)
  @Patch('payroll/:id/status')
  updatePayroll(
    @Param('id') id: string,
    @Body() body: { status: PayrollStatus },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.updatePayrollStatus(id, body.status, user);
  }
}
