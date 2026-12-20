import { Controller, Get, Post, Body, Query, Param, NotFoundException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsString, IsOptional, IsInt, Min, Max } from 'class-validator';
import { Public } from '../../common/decorators/auth.decorators';
import { PublicService } from './public.service';

class AmbulanceDto {
  @IsString() callerName: string;
  @IsString() callerPhone: string;
  @IsString() pickupAddress: string;
  @IsOptional() @IsString() severity?: string;
  @IsOptional() @IsString() notes?: string;
}

class FeedbackDto {
  @IsString() name: string;
  @IsInt() @Min(1) @Max(5) rating: number;
  @IsOptional() @IsString() category?: string;
  @IsString() message: string;
}

@ApiTags('Public')
@Public()
@Controller('public')
export class PublicController {
  constructor(private readonly service: PublicService) {}

  @Get('departments')
  departments() {
    return this.service.getDepartments();
  }

  @Get('doctors')
  doctors(@Query('departmentId') departmentId?: string) {
    return this.service.getDoctors(departmentId);
  }

  @Get('packages')
  packages() {
    return this.service.getPackages();
  }

  @Get('testimonials')
  testimonials() {
    return this.service.getTestimonials();
  }

  @Get('faqs')
  faqs() {
    return this.service.getFaqs();
  }

  @Get('queue')
  queue(@Query('doctorId') doctorId?: string) {
    return this.service.getPublicQueue(doctorId);
  }

  @Get('queue/track/:tokenCode')
  async track(@Param('tokenCode') tokenCode: string) {
    const result = await this.service.trackSingleToken(tokenCode);
    if (!result) throw new NotFoundException('Token not found for today');
    return result;
  }

  @Post('ambulance')
  requestAmbulance(@Body() dto: AmbulanceDto) {
    return this.service.createAmbulanceRequest(dto);
  }

  @Post('feedback')
  feedback(@Body() dto: FeedbackDto) {
    return this.service.submitFeedback(dto);
  }
}
