import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { STAFF_ROLES } from '../common/roles';
import { AuthUser } from '../common/types';
import { CreateScamTypeDto, ScamTypeQueryDto, UpdateScamTypeDto } from './dto/scam-type.dto';
import { ScamTypesService } from './scam-types.service';

@ApiTags('Scam types')
@ApiBearerAuth()
@Controller('scam-types')
export class ScamTypesController {
  constructor(private readonly service: ScamTypesService) {}

  @Get()
  findAll(@CurrentUser() user: AuthUser, @Query() query: ScamTypeQueryDto) {
    return this.service.findAll(user, query.includeInactive);
  }

  @Roles(...STAFF_ROLES)
  @Post()
  create(@Body() dto: CreateScamTypeDto, @CurrentUser() user: AuthUser) {
    return this.service.create(dto, user);
  }

  @Roles(...STAFF_ROLES)
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateScamTypeDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @Roles(...STAFF_ROLES)
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    await this.service.remove(id, user);
  }
}
