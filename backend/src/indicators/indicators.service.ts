import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EntityManager } from 'typeorm';
import { IndicatorType } from '../common/enums';
import { Indicator } from './indicator.entity';
import { IndicatorNormalizer, NormalizedIndicator } from './indicator-normalizer';

export interface IndicatorInput {
  type: IndicatorType;
  value: string;
}

@Injectable()
export class IndicatorsService {
  readonly normalizer: IndicatorNormalizer;

  constructor(config: ConfigService) {
    this.normalizer = new IndicatorNormalizer(config.get<string>('DEFAULT_COUNTRY_CODE', '92'));
  }

  /** Normalises, validates and de-duplicates raw indicator input. Throws 400 with field messages. */
  prepare(inputs: IndicatorInput[]): NormalizedIndicator[] {
    const errors: string[] = [];
    const result = new Map<string, NormalizedIndicator>();
    inputs.forEach((input, index) => {
      const built = this.normalizer.build(input.type, input.value);
      const error = this.normalizer.validate(input.type, built.normalizedValue);
      if (error) {
        errors.push(`indicators.${index}.value: ${error}`);
        return;
      }
      result.set(`${built.type}:${built.normalizedValue}`, built);
    });
    if (errors.length) throw new BadRequestException(errors);
    return [...result.values()];
  }

  /** Inserts new indicator rows (ON CONFLICT DO NOTHING) and returns existing + new rows. */
  async findOrCreate(
    manager: EntityManager,
    prepared: NormalizedIndicator[],
  ): Promise<Indicator[]> {
    if (prepared.length === 0) return [];
    // Always the same insert order, so two reports with the same indicators cannot deadlock.
    const key = (p: NormalizedIndicator) => `${p.type}:${p.normalizedValue}`;
    prepared = [...prepared].sort((a, b) => (key(a) < key(b) ? -1 : 1));
    await manager
      .createQueryBuilder()
      .insert()
      .into(Indicator)
      .values(prepared)
      .orIgnore()
      .execute();
    return manager.getRepository(Indicator).find({
      where: prepared.map((p) => ({ type: p.type, normalizedValue: p.normalizedValue })),
    });
  }

  ofReport(manager: EntityManager, reportId: string): Promise<Indicator[]> {
    return manager
      .getRepository(Indicator)
      .createQueryBuilder('i')
      .innerJoin('report_indicators', 'ri', 'ri."indicatorId" = i.id')
      .where('ri."reportId" = :reportId', { reportId })
      .getMany();
  }
}
