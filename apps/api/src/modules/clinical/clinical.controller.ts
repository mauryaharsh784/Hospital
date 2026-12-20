import { Controller, Get, Post, Put, Body, Param } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, IsNumber } from 'class-validator';
import { ClinicalService, RxItemInput } from './clinical.service';
import { CurrentUser, AuthenticatedUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { PERMISSIONS } from '@niramaya/shared';

class DraftDto {
  @IsOptional() @IsString() chiefComplaint?: string;
  @IsOptional() @IsString() historyNotes?: string;
  @IsOptional() @IsString() examinationNotes?: string;
  @IsOptional() @IsString() assessmentNotes?: string;
  @IsOptional() @IsString() diagnosis?: string;
  @IsOptional() @IsString() planNotes?: string;
  @IsOptional() @IsString() referralDept?: string;
  @IsOptional() @IsString() referralNotes?: string;
  @IsOptional() @IsString() followUpDate?: string;
}

class ApproveRxDto {
  @IsString() consultationId: string;
  @IsOptional() @IsString() generalAdvice?: string;
  @IsArray() items: RxItemInput[];
}

class VitalsDto {
  @IsOptional() @IsString() consultationId?: string;
  @IsOptional() @IsString() bloodPressure?: string;
  @IsOptional() @IsNumber() pulseBpm?: number;
  @IsOptional() @IsNumber() temperatureC?: number;
  @IsOptional() @IsNumber() spo2Percent?: number;
  @IsOptional() @IsNumber() weightKg?: number;
  @IsOptional() @IsNumber() heightCm?: number;
}

@ApiTags('Clinical Workspace & Prescriptions')
@ApiBearerAuth()
@Controller('clinical')
export class ClinicalController {
  constructor(private readonly service: ClinicalService) {}

  @RequirePermissions(PERMISSIONS.CONSULTATIONS_WRITE)
  @Get('workspace/:appointmentId')
  openWorkspace(@Param('appointmentId') appointmentId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.openWorkspace(appointmentId, user);
  }

  @RequirePermissions(PERMISSIONS.CONSULTATIONS_WRITE)
  @Put('consultations/:id/draft')
  autosave(
    @Param('id') id: string,
    @Body() dto: DraftDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.autosaveDraft(id, dto, user);
  }

  @RequirePermissions(PERMISSIONS.CONSULTATIONS_WRITE)
  @Post('draft-assist')
  draftAssist(@Body() body: { rawNotes: string }) {
    return this.service.generateStructuredDraft(body.rawNotes);
  }

  @RequirePermissions(PERMISSIONS.WARDS_MANAGE)
  @Post('patients/:patientId/vitals')
  recordVitals(
    @Param('patientId') patientId: string,
    @Body() dto: VitalsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const { consultationId, ...rest } = dto;
    return this.service.recordVitals(patientId, consultationId || null, rest, user);
  }

  @RequirePermissions(PERMISSIONS.PRESCRIPTIONS_APPROVE)
  @Post('prescriptions/approve')
  approveRx(@Body() dto: ApproveRxDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.approvePrescription(dto, user);
  }

  @RequirePermissions(PERMISSIONS.CONSULTATIONS_WRITE)
  @Post('consultations/:id/complete')
  complete(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.completeConsultation(id, user);
  }
}
