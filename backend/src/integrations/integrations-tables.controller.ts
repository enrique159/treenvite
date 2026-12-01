import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
  ApiOkResponse,
  ApiProperty,
} from '@nestjs/swagger';
import { ApiTokenGuard } from '../api-tokens/api-token.guard';
import { CurrentApiToken } from '../api-tokens/current-api-token.decorator';
import type { ApiTokenPrincipal } from '../api-tokens/current-api-token.decorator';
import { TablesQuery } from '../seating/seating.dto';
import { SeatingService } from '../seating/seating.service';

class TableSummary {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() spaceId: string;
  @ApiProperty() spaceName: string;
  @ApiProperty() shape: string;
  @ApiProperty() capacity: number;
  @ApiProperty() occupied: number;
  @ApiProperty() available: number;
  @ApiProperty() overflow: number;
}
class TableOccupant {
  @ApiProperty() guestId: string;
  @ApiProperty() name: string;
  @ApiProperty({ type: Number, nullable: true }) seat: number | null;
  @ApiProperty() companions: number;
  @ApiProperty() places: number;
}
class TableDetail extends TableSummary {
  @ApiProperty({ type: [TableOccupant] }) assignments: TableOccupant[];
}
class TablePage {
  @ApiProperty({ type: [TableSummary] }) items: TableSummary[];
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
  @ApiProperty() total: number;
  @ApiProperty() totalPages: number;
}
@ApiTags('Mesas')
@ApiBearerAuth('api-token')
@UseGuards(ApiTokenGuard)
@Controller('integrations/tables')
export class IntegrationsTablesController {
  constructor(private readonly seating: SeatingService) {}
  @Get()
  @ApiOperation({ summary: 'Listar mesas por espacio y ocupación' })
  @ApiOkResponse({ type: TablePage })
  list(
    @CurrentApiToken() token: ApiTokenPrincipal,
    @Query() query: TablesQuery,
  ) {
    return this.seating.tables(token.eventId, query);
  }
  @Get(':tableId')
  @ApiOperation({ summary: 'Consultar mesa y grupos asignados' })
  @ApiOkResponse({ type: TableDetail })
  detail(
    @CurrentApiToken() token: ApiTokenPrincipal,
    @Param('tableId') id: string,
  ) {
    return this.seating.table(token.eventId, id);
  }
}
