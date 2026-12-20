import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { IsArray } from 'class-validator';
import { PharmacyService } from './pharmacy.service';
import { CurrentUser, AuthenticatedUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { PERMISSIONS } from '@niramaya/shared';

class DispenseDto {
  @IsArray() allocations: Array<{ batchId: string; quantity: number }>;
}

@ApiTags('Pharmacy & Stock')
@ApiBearerAuth()
@Controller('pharmacy')
export class PharmacyController {
  constructor(private readonly service: PharmacyService) {}

  @RequirePermissions(PERMISSIONS.PHARMACY_INVENTORY)
  @Get('inventory')
  inventory() {
    return this.service.getInventoryOverview();
  }

  @RequirePermissions(PERMISSIONS.PRESCRIPTIONS_DISPENSE)
  @Get('orders')
  orders() {
    return this.service.listOrders();
  }

  @RequirePermissions(PERMISSIONS.PRESCRIPTIONS_DISPENSE)
  @Post('orders/:id/dispense')
  dispense(
    @Param('id') id: string,
    @Body() dto: DispenseDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.dispenseOrder(id, dto.allocations, user);
  }

  @RequirePermissions(PERMISSIONS.PHARMACY_INVENTORY)
  @Get('suppliers')
  suppliers() {
    return this.service.listSuppliers();
  }
}
