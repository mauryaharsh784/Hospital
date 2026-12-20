import { Controller, Get, Post, Patch, Body, Param } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { IsIn, IsString, IsOptional, IsEnum } from 'class-validator';
import { BedStatus, MarStatus } from '@prisma/client';
import { InpatientService } from './inpatient.service';
import { CurrentUser, AuthenticatedUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { PERMISSIONS } from '@niramaya/shared';

class CareDto {
  @IsIn(['TRANSFER','ROUND','DRAFT','DOSE','HANDOVER']) action: 'TRANSFER'|'ROUND'|'DRAFT'|'DOSE'|'HANDOVER';
  @IsString() notes: string;
  @IsOptional() @IsString() bedId?: string;
  @IsOptional() @IsString() itemId?: string;
  @IsOptional() @IsString() scheduledFor?: string;
}

class AdmitDto {
  @IsString() patientId: string;
  @IsString() doctorId: string;
  @IsString() bedId: string;
  @IsString() reason: string;
}

class DischargeDto {
  @IsString() dischargeDraft: string;
}

class BedStatusDto {
  @IsEnum(BedStatus) status: BedStatus;
}

class MarDto {
  @IsEnum(MarStatus) status: MarStatus;
  @IsOptional() @IsString() notes?: string;
}

@ApiTags('IPD, Wards, Beds & Nursing MAR')
@ApiBearerAuth()
@Controller('inpatient')
export class InpatientController {
  constructor(private readonly service: InpatientService) {}

  @RequirePermissions(PERMISSIONS.WARDS_MANAGE)
  @Post('admissions/:id/care')
  care(@Param('id') id: string, @Body() dto: CareDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.care(id, dto, actor);
  }

  @RequirePermissions(PERMISSIONS.WARDS_MANAGE)
  @Get('floor-map')
  floorMap() {
    return this.service.getWardsFloorMap();
  }

  @RequirePermissions(PERMISSIONS.ADMISSIONS_APPROVE)
  @Post('admissions')
  admit(@Body() dto: AdmitDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.admitPatient(dto, user);
  }

  @RequirePermissions(PERMISSIONS.ADMISSIONS_APPROVE)
  @Post('admissions/:id/discharge')
  discharge(
    @Param('id') id: string,
    @Body() dto: DischargeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.dischargePatient(id, dto.dischargeDraft, user);
  }

  @RequirePermissions(PERMISSIONS.WARDS_MANAGE)
  @Patch('beds/:id/status')
  updateBed(@Param('id') id: string, @Body() dto: BedStatusDto) {
    return this.service.updateBedStatus(id, dto.status);
  }

  @RequirePermissions(PERMISSIONS.WARDS_MANAGE)
  @Get('mar')
  marList() {
    return this.service.listMarSchedules();
  }

  @RequirePermissions(PERMISSIONS.MAR_ADMINISTER)
  @Post('mar/:scheduleId/record')
  recordMar(
    @Param('scheduleId') scheduleId: string,
    @Body() dto: MarDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.recordMar(scheduleId, dto.status, dto.notes, user);
  }
}
