import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Header,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CsrfGuard } from '../auth/csrf.guard';
import { CurrentUser } from '../common/current-user.decorator';
import type { AuthenticatedUser } from '../common/current-user.decorator';
import { AssignmentDto, ObjectDto, RevisionDto, SpaceDto } from './seating.dto';
import { SeatingGateway } from './seating.gateway';
import { SeatingService } from './seating.service';

@ApiTags('Mesas')
@Controller('events/:eventId/seating')
@UseGuards(JwtAuthGuard, CsrfGuard)
export class SeatingController {
  constructor(
    private readonly seating: SeatingService,
    private readonly gateway: SeatingGateway,
  ) {}

  private broadcast(event: string, version: number) {
    // The committed REST mutation must not fail if the ephemeral channel fails.
    void this.gateway.notifyVersion(event, version).catch(() => undefined);
  }
  @Get()
  workspace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
  ) {
    return this.seating.workspace(user.id, event);
  }
  @Post('spaces')
  async createSpace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Body() dto: SpaceDto,
  ) {
    const result = await this.seating.saveSpace(user.id, event, null, dto);
    this.broadcast(event, result.version);
    return result;
  }
  @Put('spaces/:id')
  async updateSpace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('id') id: string,
    @Body() dto: SpaceDto,
  ) {
    const result = await this.seating.saveSpace(user.id, event, id, dto);
    this.broadcast(event, result.version);
    return result;
  }
  @Delete('spaces/:id')
  async removeSpace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('id') id: string,
    @Body() dto: RevisionDto,
  ) {
    const result = await this.seating.deleteSpace(
      user.id,
      event,
      id,
      dto.version,
    );
    this.broadcast(event, result.version);
    return result;
  }
  @Post('spaces/:id/background')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: 3 * 1024 * 1024, files: 1, fields: 1 },
    }),
  )
  async upload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('id') id: string,
    @Body() dto: RevisionDto,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    const result = await this.seating.saveImage(
      user.id,
      event,
      id,
      dto.version,
      file?.buffer,
    );
    this.broadcast(event, result.version);
    return result;
  }
  @Get('spaces/:id/background')
  @Header('Cache-Control', 'private, no-store')
  async background(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('id') id: string,
  ) {
    const image = await this.seating.image(user.id, event, id);
    return new StreamableFile(image.buffer, { type: image.type });
  }
  @Post('spaces/:spaceId/objects')
  async createObject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('spaceId') space: string,
    @Body() dto: ObjectDto,
  ) {
    const result = await this.seating.saveObject(
      user.id,
      event,
      space,
      null,
      dto,
    );
    this.broadcast(event, result.version);
    return result;
  }
  @Put('spaces/:spaceId/objects/:id')
  async updateObject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('spaceId') space: string,
    @Param('id') id: string,
    @Body() dto: ObjectDto,
  ) {
    const result = await this.seating.saveObject(
      user.id,
      event,
      space,
      id,
      dto,
    );
    this.broadcast(event, result.version);
    return result;
  }
  @Delete('objects/:id')
  async removeObject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('id') id: string,
    @Body() dto: RevisionDto,
  ) {
    const result = await this.seating.deleteObject(
      user.id,
      event,
      id,
      dto.version,
    );
    this.broadcast(event, result.version);
    return result;
  }
  @Put('assignments/:guestId')
  async assign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('guestId') id: string,
    @Body() dto: AssignmentDto,
  ) {
    const result = await this.seating.assign(user.id, event, id, dto);
    this.broadcast(event, result.version);
    return result;
  }
}
