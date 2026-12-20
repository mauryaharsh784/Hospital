import { Module } from '@nestjs/common';
import { ClinicalService } from './clinical.service';
import { ClinicalController } from './clinical.controller';

@Module({
  controllers: [ClinicalController],
  providers: [ClinicalService],
})
export class ClinicalModule {}
