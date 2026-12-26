import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Indicator } from './indicator.entity';
import { IndicatorsController } from './indicators.controller';
import { IndicatorsService } from './indicators.service';
import { IntelligenceService } from './intelligence.service';
import { MatchingService } from './matching.service';

@Module({
  imports: [TypeOrmModule.forFeature([Indicator])],
  controllers: [IndicatorsController],
  providers: [IndicatorsService, MatchingService, IntelligenceService],
  exports: [IndicatorsService, MatchingService],
})
export class IndicatorsModule {}
