import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DepartmentsModule } from '../departments/departments.module';
import { ScamType } from './scam-type.entity';
import { ScamTypesController } from './scam-types.controller';
import { ScamTypesService } from './scam-types.service';

@Module({
  imports: [TypeOrmModule.forFeature([ScamType]), DepartmentsModule],
  controllers: [ScamTypesController],
  providers: [ScamTypesService],
  exports: [ScamTypesService, TypeOrmModule],
})
export class ScamTypesModule {}
