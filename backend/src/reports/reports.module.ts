import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DepartmentsModule } from '../departments/departments.module';
import { HistoryModule } from '../history/history.module';
import { IndicatorsModule } from '../indicators/indicators.module';
import { NotesModule } from '../notes/notes.module';
import { AutoAssignmentService } from './auto-assignment.service';
import { DepartmentReportsController } from './department-reports.controller';
import { Evidence } from './entities/evidence.entity';
import { Report } from './entities/report.entity';
import { ReportAssignmentsController } from './report-assignments.controller';
import { ReportAssignmentsService } from './report-assignments.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Report, Evidence]),
    DepartmentsModule,
    HistoryModule,
    IndicatorsModule,
    NotesModule,
  ],
  controllers: [ReportsController, ReportAssignmentsController, DepartmentReportsController],
  providers: [ReportsService, AutoAssignmentService, ReportAssignmentsService],
  exports: [ReportsService],
})
export class ReportsModule {}
