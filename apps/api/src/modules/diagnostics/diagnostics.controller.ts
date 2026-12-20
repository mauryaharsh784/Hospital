import { requireAnyPermission } from '../../common/decorators/auth.decorators';
import { Controller, Get, Post, Put, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, IsBoolean } from 'class-validator';
import { OrderStatus } from '@prisma/client';
import { DiagnosticsService } from './diagnostics.service';
import { CurrentUser, AuthenticatedUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { PERMISSIONS } from '@niramaya/shared';

class CreateLabOrderDto {
  @IsString() patientId: string;
  @IsOptional() @IsString() consultationId?: string;
  @IsOptional() @IsString() doctorId?: string;
  @IsArray() testIds: string[];
  @IsOptional() @IsString() priority?: string;
  @IsOptional() @IsString() clinicalNotes?: string;
}

class DraftReportDto {
  @IsString() summary: string;
  @IsArray() findings: Array<{ testName: string; value: string; unit?: string; flag?: string }>;
}

class VerifyReportDto {
  @IsBoolean() releaseToPatient: boolean;
}

class CreateRadDto {
  @IsString() patientId: string;
  @IsOptional() @IsString() consultationId?: string;
  @IsOptional() @IsString() doctorId?: string;
  @IsString() modality: string;
  @IsString() bodyPart: string;
}

class RadReportDto {
  @IsString() reportText: string;
  @IsString() impression: string;
}

@ApiTags('Laboratory & Radiology')
@ApiBearerAuth()
@Controller('diagnostics')
export class DiagnosticsController {
  constructor(private readonly service: DiagnosticsService) {}

  @Get('lab/catalog')
  catalog() {
    return this.service.getLabCatalog();
  }

  @Get('lab/orders')
  labOrders(@CurrentUser() user: AuthenticatedUser, @Query('status') status?: OrderStatus) {
    requireAnyPermission(user, PERMISSIONS.LAB_ORDER, PERMISSIONS.LAB_PROCESS, PERMISSIONS.LAB_VERIFY);
    return this.service.listLabOrders(status);
  }

  @RequirePermissions(PERMISSIONS.LAB_ORDER)
  @Post('lab/orders')
  createLab(@Body() dto: CreateLabOrderDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.createLabOrder(dto, user);
  }

  @RequirePermissions(PERMISSIONS.LAB_PROCESS)
  @Post('lab/orders/:id/collect')
  collect(@Param('id') id: string) {
    return this.service.collectSample(id);
  }

  @RequirePermissions(PERMISSIONS.LAB_PROCESS)
  @Post('lab/orders/:id/draft-report')
  draftReport(@Param('id') id: string, @Body() dto: DraftReportDto) {
    return this.service.saveDraftReport(id, dto.summary, dto.findings);
  }

  @RequirePermissions(PERMISSIONS.LAB_VERIFY)
  @Post('lab/reports/:reportId/verify')
  verify(
    @Param('reportId') reportId: string,
    @Body() dto: VerifyReportDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.verifyReport(reportId, dto.releaseToPatient, user);
  }

  @Get('radiology/orders')
  radOrders(@CurrentUser() user: AuthenticatedUser) {
    requireAnyPermission(user, PERMISSIONS.RADIOLOGY_ORDER, PERMISSIONS.RADIOLOGY_REPORT);
    return this.service.listRadiologyOrders();
  }

  @RequirePermissions(PERMISSIONS.RADIOLOGY_ORDER)
  @Post('radiology/orders')
  createRad(@Body() dto: CreateRadDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.createRadiologyOrder(dto, user);
  }

  @RequirePermissions(PERMISSIONS.RADIOLOGY_REPORT)
  @Put('radiology/orders/:id/report')
  radReport(@Param('id') id: string, @Body() dto: RadReportDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.submitRadiologyReport(id, dto.reportText, dto.impression, user);
  }
}
