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
import { SeatingService } from './seating.service';

@ApiTags('Mesas')
@Controller('events/:eventId/seating')
@UseGuards(JwtAuthGuard, CsrfGuard)
export class SeatingController {
  constructor(private readonly seating: SeatingService) {}
  @Get()
  workspace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
  ) {
    return this.seating.workspace(user.id, event);
  }
  @Post('spaces')
  createSpace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Body() dto: SpaceDto,
  ) {
    return this.seating.saveSpace(user.id, event, null, dto);
  }
  @Put('spaces/:id')
  updateSpace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('id') id: string,
    @Body() dto: SpaceDto,
  ) {
    return this.seating.saveSpace(user.id, event, id, dto);
  }
  @Delete('spaces/:id')
  removeSpace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('id') id: string,
    @Body() dto: RevisionDto,
  ) {
    return this.seating.deleteSpace(user.id, event, id, dto.version);
  }
  @Post('spaces/:id/background')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: 3 * 1024 * 1024, files: 1, fields: 1 },
    }),
  )
  upload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('id') id: string,
    @Body() dto: RevisionDto,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    return this.seating.saveImage(
      user.id,
      event,
      id,
      dto.version,
      file?.buffer,
    );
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
  createObject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('spaceId') space: string,
    @Body() dto: ObjectDto,
  ) {
    return this.seating.saveObject(user.id, event, space, null, dto);
  }
  @Put('spaces/:spaceId/objects/:id')
  updateObject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('spaceId') space: string,
    @Param('id') id: string,
    @Body() dto: ObjectDto,
  ) {
    return this.seating.saveObject(user.id, event, space, id, dto);
  }
  @Delete('objects/:id')
  removeObject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('id') id: string,
    @Body() dto: RevisionDto,
  ) {
    return this.seating.deleteObject(user.id, event, id, dto.version);
  }
  @Put('assignments/:guestId')
  assign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId') event: string,
    @Param('guestId') id: string,
    @Body() dto: AssignmentDto,
  ) {
    return this.seating.assign(user.id, event, id, dto);
  }
}
