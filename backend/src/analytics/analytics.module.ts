import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { OfficerStatsService } from './officer-stats.service';

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService, OfficerStatsService],
  exports: [AnalyticsService, OfficerStatsService],
})
export class AnalyticsModule {}
