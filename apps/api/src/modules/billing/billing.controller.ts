import { requireAnyPermission } from '../../common/decorators/auth.decorators';
import type { Request } from 'express';
import { Controller, RawBodyRequest, Req, Get, Post, Body, Param, Headers } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, IsInt, IsEnum } from 'class-validator';
import { PaymentMethod } from '@prisma/client';
import { BillingService } from './billing.service';
import { CurrentUser, AuthenticatedUser, RequirePermissions, Public } from '../../common/decorators/auth.decorators';
import { PERMISSIONS } from '@niramaya/shared';

class CreateInvoiceDto {
  @IsString() patientId: string;
  @IsOptional() @IsInt() discountMinor?: number;
  @IsOptional() @IsString() discountNote?: string;
  @IsOptional() @IsInt() taxMinor?: number;
  @IsArray() items: Array<{ departmentTag: string; description: string; quantity: number; unitPriceMinor: number }>;
}

class RecordPaymentDto {
  @IsString() invoiceId: string;
  @IsInt() amountMinor: number;
  @IsEnum(PaymentMethod) method: PaymentMethod;
  @IsString() idempotencyKey: string;
  @IsOptional() @IsString() gatewayRef?: string;
}

class RefundDto {
  @IsInt() amountMinor: number;
  @IsString() reason: string;
}

@ApiTags('Billing & Financial Management')
@ApiBearerAuth()
@Controller('billing')
export class BillingController {
  constructor(private readonly service: BillingService) {}

  @Get('invoices')
  list(@CurrentUser() user: AuthenticatedUser) {
    if (user.role !== 'PATIENT') requireAnyPermission(user, PERMISSIONS.BILLING_READ);
    return this.service.listInvoices(user);
  }

  @RequirePermissions(PERMISSIONS.BILLING_WRITE)
  @Post('invoices')
  create(@Body() dto: CreateInvoiceDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.createInvoice(dto, user);
  }

  @RequirePermissions(PERMISSIONS.BILLING_WRITE)
  @Post('payments')
  pay(@Body() dto: RecordPaymentDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.recordPayment(dto, user.userId);
  }

  @Public()
  @Post('webhooks/payment')
  webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-webhook-signature') sig: string,
    @Body() body: { invoiceId: string; amountMinor: number; gatewayRef: string; idempotencyKey: string },
  ) {
    return this.service.handleWebhook(req.rawBody?.toString('utf8') || '', sig || '', body);
  }

  @RequirePermissions(PERMISSIONS.BILLING_REFUND)
  @Post('payments/:id/refund')
  refund(@Param('id') id: string, @Body() dto: RefundDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.refundPayment(id, dto.amountMinor, dto.reason, user);
  }

  @RequirePermissions(PERMISSIONS.BILLING_READ)
  @Get('summary')
  summary() {
    return this.service.getRevenueSummary();
  }
}
