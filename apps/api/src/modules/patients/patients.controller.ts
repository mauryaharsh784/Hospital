import { requireAnyPermission } from '../../common/decorators/auth.decorators';
import { Controller, Get, Post, Put, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { IsString, IsOptional, IsBoolean, IsArray } from 'class-validator';
import { Gender } from '@prisma/client';
import { PatientsService } from './patients.service';
import { CurrentUser, AuthenticatedUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { PERMISSIONS } from '@niramaya/shared';

class CreatePatientDto {
  @IsString() fullName: string;
  @IsString() phone: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() gender?: Gender;
  @IsOptional() @IsString() bloodGroup?: string;
  @IsOptional() @IsString() dateOfBirth?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsArray() allergies?: string[];
  @IsOptional() @IsArray() chronicConditions?: string[];
  @IsOptional() @IsString() emergencyContactName?: string;
  @IsOptional() @IsString() emergencyContactPhone?: string;
}

class ConsentDto {
  @IsString() scope: string;
  @IsBoolean() granted: boolean;
}

@ApiTags('Patients')
@ApiBearerAuth()
@Controller('patients')
export class PatientsController {
  constructor(private readonly service: PatientsService) {}

  @RequirePermissions(PERMISSIONS.PATIENTS_READ)
  @Get()
  list(
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.list(search, Number(page) || 1, Math.min(100, Number(limit) || 25));
  }

  @Get('me/profile')
  myProfile(@CurrentUser() user: AuthenticatedUser) {
    if (!user.patientId) return null;
    return this.service.getPatient360(user.patientId, user);
  }

  @Get(':id')
  get360(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    if (user.role !== 'PATIENT') requireAnyPermission(user, PERMISSIONS.PATIENTS_READ);
    return this.service.getPatient360(id, user);
  }

  @RequirePermissions(PERMISSIONS.PATIENTS_WRITE)
  @Post()
  create(@Body() dto: CreatePatientDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.create(dto, user);
  }

  @Put(':id/consent')
  updateConsent(
    @Param('id') id: string,
    @Body() dto: ConsentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.role !== 'PATIENT') requireAnyPermission(user, PERMISSIONS.PATIENTS_WRITE);
    return this.service.updateConsent(id, dto.scope, dto.granted, user);
  }
}
