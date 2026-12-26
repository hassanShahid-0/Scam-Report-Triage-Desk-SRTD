import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActionsController } from '../actions/actions.controller';
import { CaseAction } from '../actions/action.entity';
import { ActionsService } from '../actions/actions.service';
import { DepartmentsModule } from '../departments/departments.module';
import { HistoryModule } from '../history/history.module';
import { Case } from './entities/case.entity';
import { CaseTimelineService } from './case-timeline.service';
import { CasesController } from './cases.controller';
import { CasesService } from './cases.service';

@Module({
  imports: [TypeOrmModule.forFeature([Case, CaseAction]), DepartmentsModule, HistoryModule],
  controllers: [CasesController, ActionsController],
  providers: [CasesService, CaseTimelineService, ActionsService],
  exports: [CasesService],
})
export class CasesModule {}
