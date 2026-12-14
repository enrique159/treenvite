import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, Not, Repository } from 'typeorm';
import { EventAccessGrant } from '../access-codes/entities/event-access-grant.entity';
import { ApiToken } from '../api-tokens/entities/api-token.entity';
import { ApiException } from '../common/api-exception';
import { EventRole, EventStatus, isWeddingEvent } from '../common/domain.enums';
import { Guest } from '../guests/entities/guest.entity';
import { EventMember } from '../members/entities/event-member.entity';
import {
  CreateEventDto,
  EventListQueryDto,
  UpdateEventDto,
} from './dto/event.dto';
import { Event } from './entities/event.entity';
import { EventAccessService } from './event-access.service';
import { syncEventOrganizers } from './event-organizers';

@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(Event) private readonly events: Repository<Event>,
    @InjectRepository(EventMember)
    private readonly members: Repository<EventMember>,
    @InjectRepository(EventAccessGrant)
    private readonly grants: Repository<EventAccessGrant>,
    @InjectRepository(ApiToken)
    private readonly apiTokens: Repository<ApiToken>,
    private readonly access: EventAccessService,
  ) {}

  async list(userId: string, query: EventListQueryDto) {
    const memberships = await this.members.find({
      where: { userId },
      select: { eventId: true },
    });
    const grants = await this.grants
      .createQueryBuilder('grant')
      .innerJoin('grant.accessCode', 'accessCode')
      .select('grant.eventId', 'eventId')
      .where('grant.userId = :userId', { userId })
      .andWhere('grant.expiresAt > :now', { now: new Date() })
      .andWhere('accessCode.expiresAt > :now', { now: new Date() })
      .andWhere('accessCode.revokedAt IS NULL')
      .getRawMany<{ eventId: string }>();
    const accessible = [
      ...new Set([
        ...memberships.map((item) => item.eventId),
        ...grants.map((item) => item.eventId),
      ]),
    ];
    const where = accessible.length
      ? [{ ownerId: userId }, { id: In(accessible) }]
      : [{ ownerId: userId }];
    const [items, total] = await this.events.findAndCount({
      where,
      order: { startsAt: 'ASC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
    return { items, page: query.page, limit: query.limit, total };
  }

  async create(userId: string, dto: CreateEventDto): Promise<Event> {
    return this.events.manager.transaction(async (manager) => {
      const event = await manager.save(Event, {
        ownerId: userId,
        name: dto.name.trim(),
        type: dto.type.trim(),
        startsAt: new Date(dto.startsAt),
        location: dto.location.trim(),
        organizadores: dto.organizadores?.length ? dto.organizadores : null,
        status: EventStatus.DRAFT,
        color: dto.color ?? '#e96f51',
      });
      if (event.organizadores)
        await syncEventOrganizers(manager, event.id, event.organizadores);
      return event;
    });
  }

  async get(userId: string, id: string) {
    const role = await this.access.requireRole(id, userId, EventRole.VIEWER);
    const event = await this.events.findOne({ where: { id } });
    return Object.assign(event!, {
      role,
      organizerOptions: await this.organizerOptions(this.events.manager, id),
    });
  }

  async update(userId: string, id: string, dto: UpdateEventDto) {
    const role = await this.access.requireRole(id, userId, EventRole.EDITOR);
    return this.events.manager.transaction(async (manager) => {
      const event = await manager.findOne(Event, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!event)
        throw new ApiException(
          HttpStatus.NOT_FOUND,
          'EVENT_NOT_FOUND',
          'El evento no existe',
        );
      if (dto.version && dto.version !== event.version) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'EVENT_VERSION_CONFLICT',
          'El evento cambió desde que lo abriste',
        );
      }
      if (
        isWeddingEvent(event.type) &&
        dto.type !== undefined &&
        !isWeddingEvent(dto.type)
      ) {
        await manager.update(
          Guest,
          { eventId: id, weddingPartner: Not(IsNull()) },
          { weddingPartner: null },
        );
      }
      if (dto.organizadores !== undefined) {
        await syncEventOrganizers(
          manager,
          id,
          dto.organizadores ?? [],
          dto.organizerOrigins,
        );
      }
      await manager.update(Event, id, {
        name: dto.name?.trim(),
        type: dto.type?.trim(),
        startsAt: dto.startsAt ? new Date(dto.startsAt) : undefined,
        location: dto.location?.trim(),
        status: dto.status,
        color: dto.color,
        organizadores:
          dto.organizadores?.length === 0 ? null : dto.organizadores,
      });
      return Object.assign(await manager.findOneByOrFail(Event, { id }), {
        role,
        organizerOptions: await this.organizerOptions(manager, id),
      });
    });
  }

  private async organizerOptions(manager: EntityManager, eventId: string) {
    return manager.find(Guest, {
      where: { eventId, organizerOrder: Not(IsNull()) },
      select: { id: true, name: true },
      order: { organizerOrder: 'ASC' },
    });
  }

  async remove(userId: string, id: string): Promise<{ message: string }> {
    await this.access.requireRole(id, userId, EventRole.OWNER);
    const event = await this.events.findOne({ where: { id } });
    if (event) {
      await this.apiTokens.update(
        { eventId: id, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
      await this.events.softRemove(event);
    }
    return { message: 'Evento eliminado' };
  }
}
