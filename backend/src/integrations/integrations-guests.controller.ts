import { SeatingService } from '../seating/seating.service';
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
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiTokenGuard } from '../api-tokens/api-token.guard';
import { ApiTokensService } from '../api-tokens/api-tokens.service';
import { CurrentApiToken } from '../api-tokens/current-api-token.decorator';
import type { ApiTokenPrincipal } from '../api-tokens/current-api-token.decorator';
import { ApiException } from '../common/api-exception';
import { GuestsService } from '../guests/guests.service';
import {
  IntegrationCreatedGuestsDto,
  IntegrationCreateGuestBatchDto,
  IntegrationCreateGuestDto,
  IntegrationErrorDto,
  IntegrationGuestListQueryDto,
  IntegrationGuestPageDto,
  IntegrationGuestResponseDto,
  IntegrationUpdateGuestDto,
  toIntegrationGuest,
} from './dto/integration-guest.dto';

@ApiTags('Invitados')
@ApiBearerAuth('api-token')
@Controller('integrations')
@UseGuards(ApiTokenGuard)
export class IntegrationsGuestsController {
  constructor(
    private readonly guests: GuestsService,
    private readonly seating: SeatingService,
    private readonly apiTokens: ApiTokensService,
  ) {}

  @Post('events/:eventId/guests')
  @ApiOperation({
    summary: 'Crear un invitado',
    description:
      'Requiere un token `read_write` del evento indicado. Sólo `name` es obligatorio.',
  })
  @ApiParam({ name: 'eventId', schema: { type: 'string', format: 'uuid' } })
  @ApiCreatedResponse({ type: IntegrationGuestResponseDto })
  @ApiResponse({
    status: 400,
    type: IntegrationErrorDto,
    description: 'Ruta o invitado inválido.',
  })
  @ApiResponse({ status: 401, type: IntegrationErrorDto })
  @ApiResponse({
    status: 403,
    type: IntegrationErrorDto,
    description: 'El token es de sólo lectura.',
  })
  @ApiResponse({
    status: 404,
    type: IntegrationErrorDto,
    description: 'El evento está fuera del alcance del token.',
  })
  @ApiResponse({ status: 429, type: IntegrationErrorDto })
  async create(
    @CurrentApiToken() token: ApiTokenPrincipal,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: IntegrationCreateGuestDto,
  ): Promise<IntegrationGuestResponseDto> {
    this.requireCreateAccess(token, eventId);
    const [guest] = await this.guests.createManyForEvent(token.eventId, [dto]);
    return toIntegrationGuest(guest);
  }

  @Post('events/:eventId/guests/batch')
  @ApiOperation({
    summary: 'Crear invitados por lote',
    description:
      'Requiere un token `read_write` del evento indicado. Crea de 1 a 100 invitados en una sola transacción y devuelve los resultados en el orden de la solicitud.',
  })
  @ApiParam({ name: 'eventId', schema: { type: 'string', format: 'uuid' } })
  @ApiCreatedResponse({ type: IntegrationCreatedGuestsDto })
  @ApiResponse({
    status: 400,
    type: IntegrationErrorDto,
    description: 'Ruta o lote inválido.',
  })
  @ApiResponse({ status: 401, type: IntegrationErrorDto })
  @ApiResponse({
    status: 403,
    type: IntegrationErrorDto,
    description: 'El token es de sólo lectura.',
  })
  @ApiResponse({
    status: 404,
    type: IntegrationErrorDto,
    description: 'El evento está fuera del alcance del token.',
  })
  @ApiResponse({ status: 429, type: IntegrationErrorDto })
  async createBatch(
    @CurrentApiToken() token: ApiTokenPrincipal,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: IntegrationCreateGuestBatchDto,
  ): Promise<IntegrationCreatedGuestsDto> {
    this.requireCreateAccess(token, eventId);
    const guests = await this.guests.createManyForEvent(
      token.eventId,
      dto.guests,
    );
    return { items: guests.map((guest) => toIntegrationGuest(guest)) };
  }

  private requireCreateAccess(token: ApiTokenPrincipal, eventId: string): void {
    this.apiTokens.requireWrite(token);
    if (token.eventId.toLowerCase() !== eventId.toLowerCase()) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'EVENT_NOT_FOUND',
        'El evento no existe',
      );
    }
  }

  @Get('guests')
  @ApiOperation({
    summary: 'Listar invitados',
    description:
      'Devuelve los invitados del evento asociado al token. La paginación usa `page` y `limit`.',
  })
  @ApiOkResponse({ type: IntegrationGuestPageDto })
  @ApiResponse({
    status: 400,
    type: IntegrationErrorDto,
    description: 'Parámetros inválidos.',
  })
  @ApiResponse({
    status: 401,
    type: IntegrationErrorDto,
    description: 'Token inválido, vencido o revocado.',
  })
  @ApiResponse({
    status: 429,
    type: IntegrationErrorDto,
    description: 'Límite de solicitudes excedido.',
  })
  async list(
    @CurrentApiToken() token: ApiTokenPrincipal,
    @Query() query: IntegrationGuestListQueryDto,
  ): Promise<IntegrationGuestPageDto> {
    const page = await this.guests.listForEvent(token.eventId, query);
    const seating = await this.seating.guestSeating(
      token.eventId,
      page.items.map((g) => g.id),
    );
    return {
      ...page,
      items: page.items.map((g) => toIntegrationGuest(g, seating.get(g.id))),
    };
  }

  @Get('guests/:guestId')
  @ApiOperation({ summary: 'Consultar un invitado' })
  @ApiOkResponse({ type: IntegrationGuestResponseDto })
  @ApiResponse({ status: 401, type: IntegrationErrorDto })
  @ApiResponse({
    status: 404,
    type: IntegrationErrorDto,
    description: 'El invitado no existe en el evento del token.',
  })
  async get(
    @CurrentApiToken() token: ApiTokenPrincipal,
    @Param('guestId') guestId: string,
  ): Promise<IntegrationGuestResponseDto> {
    return toIntegrationGuest(
      await this.guests.getForEvent(token.eventId, guestId),
      (await this.seating.guestSeating(token.eventId, [guestId])).get(guestId),
    );
  }

  @Patch('guests/:guestId')
  @ApiOperation({
    summary: 'Actualizar un invitado',
    description:
      'Requiere un token `read_write` y la `version` obtenida en la consulta más reciente. Los campos omitidos no cambian; `null` limpia campos anulables.',
  })
  @ApiBody({
    type: IntegrationUpdateGuestDto,
    examples: {
      confirmation: {
        summary: 'Confirmar asistencia',
        value: { rsvp: 'confirmed', companions: 1, version: 3 },
      },
      clearNotes: {
        summary: 'Limpiar notas',
        value: { notes: null, version: 3 },
      },
    },
  })
  @ApiOkResponse({ type: IntegrationGuestResponseDto })
  @ApiResponse({
    status: 400,
    type: IntegrationErrorDto,
    description: 'Cuerpo inválido o sin cambios.',
  })
  @ApiResponse({ status: 401, type: IntegrationErrorDto })
  @ApiResponse({
    status: 403,
    type: IntegrationErrorDto,
    description: 'El token es de sólo lectura.',
  })
  @ApiResponse({ status: 404, type: IntegrationErrorDto })
  @ApiResponse({
    status: 409,
    type: IntegrationErrorDto,
    description: 'La versión quedó obsoleta.',
  })
  async update(
    @CurrentApiToken() token: ApiTokenPrincipal,
    @Param('guestId') guestId: string,
    @Body() dto: IntegrationUpdateGuestDto,
  ): Promise<IntegrationGuestResponseDto> {
    this.apiTokens.requireWrite(token);
    const changedFields = Object.keys(dto).filter(
      (field) => field !== 'version',
    );
    if (!changedFields.length) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'NO_GUEST_CHANGES',
        'Incluye al menos un campo del invitado para actualizar',
      );
    }
    return toIntegrationGuest(
      await this.guests.updateForEvent(token.eventId, guestId, dto),
      (await this.seating.guestSeating(token.eventId, [guestId])).get(guestId),
    );
  }

  @Delete('guests/:guestId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Eliminar un invitado',
    description:
      'Requiere un token `read_write` del evento. Reasigna los invitados que tengan este ID como `parentId` antes de eliminarlo.',
  })
  @ApiParam({ name: 'guestId', schema: { type: 'string', format: 'uuid' } })
  @ApiNoContentResponse({ description: 'Invitado eliminado.' })
  @ApiResponse({
    status: 400,
    type: IntegrationErrorDto,
    description: 'UUID inválido.',
  })
  @ApiResponse({ status: 401, type: IntegrationErrorDto })
  @ApiResponse({
    status: 403,
    type: IntegrationErrorDto,
    description: 'El token es de sólo lectura.',
  })
  @ApiResponse({
    status: 404,
    type: IntegrationErrorDto,
    description: 'El invitado no existe en el evento del token.',
  })
  @ApiResponse({
    status: 409,
    type: IntegrationErrorDto,
    description: 'GUEST_HAS_CHILDREN. Reasigna a los invitados relacionados.',
  })
  @ApiResponse({ status: 429, type: IntegrationErrorDto })
  async remove(
    @CurrentApiToken() token: ApiTokenPrincipal,
    @Param('guestId', ParseUUIDPipe) guestId: string,
  ): Promise<void> {
    this.apiTokens.requireWrite(token);
    await this.guests.removeForEvent(token.eventId, guestId);
  }
}
