import { Column, Entity, Index, JoinColumn, ManyToOne, Relation } from 'typeorm';
import { BaseEntity } from '../common/base.entity';
import { RiskLevel } from '../common/enums';
import type { Department } from '../departments/entities/department.entity';

@Entity('scam_types')
export class ScamType extends BaseEntity {
  @Index('UQ_scam_types_name', { unique: true })
  @Column({ length: 80 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'enum', enum: RiskLevel, enumName: 'risk_level_enum', default: RiskLevel.MEDIUM })
  riskLevel!: RiskLevel;

  @Column({ default: true })
  isActive!: boolean;

  /** New reports of this type go to this department; null means the default department. */
  @Column({ type: 'uuid', nullable: true })
  departmentId!: string | null;

  @ManyToOne('Department', { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'departmentId' })
  department?: Relation<Department> | null;
}
