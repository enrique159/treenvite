import { SeatingAssignment } from '../seating/seating.entities';
import {
  advanceSeatingVersion,
  lockSeatingEvent,
} from '../seating/seating-revision';
import {
  HttpStatus,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, Not, Repository } from 'typeorm';
import { ApiException } from '../common/api-exception';
import { EventRole, RsvpStatus, isWeddingEvent } from '../common/domain.enums';
import { Event } from '../events/entities/event.entity';
import { EventAccessService } from '../events/event-access.service';
import {
  CreateGuestDto,
  GuestListQueryDto,
  UpdateGuestDto,
  WeddingCoupleDto,
} from './dto/guest.dto';
import { Guest, type GuestTreePosition } from './entities/guest.entity';
import {
  createGuestAvatar,
  guestAvatarColors,
  type GuestAvatar,
} from './guest-avatar';
import { GuestGroupsService } from './guest-groups.service';
import { RelationSuggestionsService } from './relation-suggestions.service';

function normalizeOptionalContact(
  value: string | null | undefined,
): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function normalizeOptionalEmail(value: string | null | undefined) {
  return normalizeOptionalContact(value)?.toLowerCase() ?? null;
}

function resolveCompanionNames(
  companions: number,
  names?: string[],
  currentNames?: string[] | null,
): string[] | null {
  if (names && names.length > companions) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'TOO_MANY_COMPANION_NAMES',
      'La lista de nombres supera el número de acompañantes',
    );
  }
  const updatedNames =
    names?.map((name) => name.trim()) ?? currentNames?.slice(0, companions);
  return updatedNames?.some(Boolean) ? updatedNames : null;
}

function resolveCompanionRsvps(
  companions: number,
  statuses?: RsvpStatus[],
  current?: RsvpStatus[] | null,
): RsvpStatus[] {
  if (statuses && statuses.length > companions) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'TOO_MANY_COMPANION_RSVPS',
      'La lista de estados supera el número de acompañantes',
    );
  }
  const source = statuses ?? current ?? [];
  return Array.from(
    { length: companions },
    (_, index) => source[index] ?? RsvpStatus.PENDING,
  );
}

function normalizeAvatar({
  color,
  mode,
  text,
  icon,
}: GuestAvatar): GuestAvatar {
  return {
    color,
    mode,
    ...(mode === 'text' && { text }),
    ...(mode === 'icon' && { icon }),
  };
}

@Injectable()
export class GuestsService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(Guest) private readonly guests: Repository<Guest>,
    private readonly access: EventAccessService,
    private readonly relationSuggestions: RelationSuggestionsService,
    private readonly groups: GuestGroupsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    // Keep colors stable for guests created before the avatar column existed.
    await this.guests
      .createQueryBuilder()
      .update(Guest)
      .set({
        avatar: () =>
          "JSON_OBJECT('color', ELT(1 + FLOOR(RAND() * :colorCount), :...avatarColors), 'mode', 'initials')",
        version: () => '`version`',
        updatedAt: () => '`updatedAt`',
      })
      .where('avatar IS NULL AND organizerOrder IS NULL')
      .setParameters({
        colorCount: guestAvatarColors.length,
        avatarColors: guestAvatarColors,
      })
      .execute();
  }

  async list(userId: string, eventId: string, query: GuestListQueryDto) {
    await this.access.requireRole(eventId, userId, EventRole.VIEWER);
    return this.listForEvent(eventId, query);
  }

  async listForEvent(eventId: string, query: GuestListQueryDto) {
    const builder = this.guests
      .createQueryBuilder('guest')
      .where('guest.eventId = :eventId', { eventId })
      .andWhere('guest.organizerOrder IS NULL');
    if (query.search) {
      builder.andWhere(
        '(guest.name LIKE :search OR guest.email LIKE :search OR guest.phone LIKE :search)',
        {
          search: `%${query.search.trim()}%`,
        },
      );
    }
    if (query.rsvp)
      builder.andWhere('guest.rsvp = :rsvp', { rsvp: query.rsvp });
    if (query.group)
      builder.andWhere('guest.groupName = :group', { group: query.group });
    const allowedSort = [
      'name',
      'groupName',
      'relationLabel',
      'invitedBySide',
      'invitationSent',
      'rsvp',
      'companions',
      'createdAt',
    ].includes(query.sort)
      ? query.sort
      : 'name';
    const direction = query.direction.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
    if (query.sort === 'invitedByOrganizerId') {
      builder
        .leftJoin('guest.invitedByOrganizer', 'organizer')
        .addSelect('organizer.name');
      builder.orderBy('organizer.name', direction);
    } else {
      builder.orderBy(`guest.${allowedSort}`, direction);
    }
    builder
      .addOrderBy('guest.id', 'ASC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit);
    const [items, total] = await builder.getManyAndCount();
    return {
      items,
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    };
  }

  async getForEvent(
    eventId: string,
    guestId: string,
    repository = this.guests,
  ): Promise<Guest> {
    const guest = await repository.findOne({
      where: { id: guestId, eventId, organizerOrder: IsNull() },
    });
    if (!guest)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'GUEST_NOT_FOUND',
        'El invitado no existe',
      );
    return guest;
  }

  async tree(userId: string, eventId: string): Promise<Guest[]> {
    await this.access.requireRole(eventId, userId, EventRole.VIEWER);
    return this.guests.find({ where: { eventId }, order: { name: 'ASC' } });
  }

  async updateTreePosition(
    userId: string,
    eventId: string,
    guestId: string,
    { x, y }: GuestTreePosition,
  ): Promise<GuestTreePosition> {
    await this.access.requireRole(eventId, userId, EventRole.EDITOR);
    const treePosition = { x, y };
    const result = await this.guests.update(
      { id: guestId, eventId },
      {
        treePosition,
        // Moving a card is independent of edits to the guest form.
        version: () => '`version`',
        updatedAt: () => '`updatedAt`',
      },
    );
    if (result.affected !== 1) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'GUEST_NOT_FOUND',
        'El invitado no existe',
      );
    }
    return treePosition;
  }

  async setWeddingCouple(
    userId: string,
    eventId: string,
    dto: WeddingCoupleDto,
  ): Promise<Guest[]> {
    await this.access.requireRole(eventId, userId, EventRole.EDITOR);
    const first = dto.firstGuestId?.toLowerCase();
    const second = dto.secondGuestId?.toLowerCase();
    if (first && first === second) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'DUPLICATE_WEDDING_PARTNER',
        'Elige dos personas distintas',
      );
    }
    const slots = new Map<string, 1 | 2>();
    if (first) slots.set(first, 1);
    if (second) slots.set(second, 2);

    return this.guests.manager.transaction(async (manager) => {
      const event = await manager.findOne(Event, {
        where: { id: eventId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!event || !isWeddingEvent(event.type)) {
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          'EVENT_IS_NOT_WEDDING',
          'La pareja sólo se puede definir en una boda',
        );
      }
      const guests = manager.getRepository(Guest);
      const assigned = await guests.findBy({
        eventId,
        weddingPartner: Not(IsNull()),
      });
      const changed = assigned.filter(
        (guest) => guest.weddingPartner !== slots.get(guest.id),
      );
      if (changed.length) {
        await guests.update(
          { eventId, id: In(changed.map(({ id }) => id)) },
          { weddingPartner: null },
        );
      }
      for (const [id, weddingPartner] of slots) {
        if (
          assigned.some(
            (guest) =>
              guest.id === id &&
              guest.weddingPartner === weddingPartner &&
              guest.parentId === null,
          )
        )
          continue;
        const result = await guests.update(
          { id, eventId, organizerOrder: IsNull() },
          { weddingPartner, parentId: null },
        );
        if (result.affected !== 1) {
          throw new ApiException(
            HttpStatus.BAD_REQUEST,
            'WEDDING_PARTNER_NOT_IN_EVENT',
            'La persona seleccionada debe pertenecer a esta boda',
          );
        }
      }
      return guests.find({ where: { eventId }, order: { name: 'ASC' } });
    });
  }

  async create(
    userId: string,
    eventId: string,
    dto: CreateGuestDto,
  ): Promise<Guest> {
    await this.access.requireRole(eventId, userId, EventRole.EDITOR);
    if (!dto.invitedByOrganizerId && !this.groups.isCustom(dto.groupName)) {
      return this.guests.save(await this.prepareGuest(eventId, dto));
    }
    return this.guests.manager.transaction(async (manager) => {
      await lockSeatingEvent(manager, eventId);
      const guest = await this.prepareGuest(eventId, dto, manager);
      await this.groups.register(manager, eventId, [guest.groupName]);
      return manager.getRepository(Guest).save(guest);
    });
  }

  async createManyForEvent(
    eventId: string,
    dtos: CreateGuestDto[],
  ): Promise<Guest[]> {
    return this.guests.manager.transaction(
      'READ COMMITTED',
      async (manager) => {
        await lockSeatingEvent(manager, eventId);
        const guests: Guest[] = [];
        for (const dto of dtos) {
          guests.push(await this.prepareGuest(eventId, dto, manager));
        }
        await this.groups.register(
          manager,
          eventId,
          guests.map(({ groupName }) => groupName),
        );
        return manager.getRepository(Guest).save(guests);
      },
    );
  }

  private async prepareGuest(
    eventId: string,
    dto: CreateGuestDto,
    manager?: EntityManager,
  ): Promise<Guest> {
    const repository = manager?.getRepository(Guest) ?? this.guests;
    const companions = dto.companions ?? 0;
    const companionNames = resolveCompanionNames(
      companions,
      dto.companionNames,
    );
    await this.validateParent(
      eventId,
      dto.parentId ?? null,
      undefined,
      repository,
    );
    await this.validateInvitingOrganizer(
      eventId,
      dto.invitedByOrganizerId,
      repository,
    );
    const relationLabel = await this.relationSuggestions.resolve(
      eventId,
      dto.relationLabel ?? 'Invitado',
      manager,
    );
    return repository.create({
      eventId,
      parentId: dto.parentId ?? null,
      name: dto.name.trim(),
      email: normalizeOptionalEmail(dto.email),
      phone: normalizeOptionalContact(dto.phone),
      groupName: dto.groupName?.trim() || 'Sin grupo',
      relationLabel,
      invitedBySide: dto.invitedBySide ?? null,
      invitedByOrganizerId: dto.invitedByOrganizerId ?? null,
      invitationSent: dto.invitationSent ?? false,
      rsvp: dto.rsvp ?? RsvpStatus.PENDING,
      companions,
      companionNames,
      companionRsvps: resolveCompanionRsvps(companions, dto.companionRsvps),
      dietary: dto.dietary?.trim() ?? null,
      notes: dto.notes?.trim() ?? null,
      avatar: dto.avatar ? normalizeAvatar(dto.avatar) : createGuestAvatar(),
    });
  }

  async update(
    userId: string,
    eventId: string,
    guestId: string,
    dto: UpdateGuestDto,
  ): Promise<Guest> {
    await this.access.requireRole(eventId, userId, EventRole.EDITOR);
    return this.updateForEvent(eventId, guestId, dto);
  }

  async updateForEvent(
    eventId: string,
    guestId: string,
    dto: UpdateGuestDto,
  ): Promise<Guest> {
    const guest = await this.getForEvent(eventId, guestId);
    if (dto.version && dto.version !== guest.version) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'GUEST_VERSION_CONFLICT',
        'El invitado cambió desde que lo abriste',
      );
    }
    const companions = dto.companions ?? guest.companions;
    const companionNames = resolveCompanionNames(
      companions,
      dto.companionNames,
      guest.companionNames,
    );
    if (dto.parentId !== undefined) {
      await this.validateParent(eventId, dto.parentId, guestId);
      guest.parentId = dto.parentId;
    }
    if (dto.name !== undefined) guest.name = dto.name.trim();
    if (dto.email !== undefined)
      guest.email = normalizeOptionalEmail(dto.email);
    if (dto.phone !== undefined)
      guest.phone = normalizeOptionalContact(dto.phone);
    if (dto.groupName !== undefined)
      guest.groupName = dto.groupName?.trim() || 'Sin grupo';
    if (dto.relationLabel !== undefined)
      guest.relationLabel = await this.relationSuggestions.resolve(
        eventId,
        dto.relationLabel,
      );
    if (dto.invitedBySide !== undefined)
      guest.invitedBySide = dto.invitedBySide;
    if (dto.invitationSent !== undefined)
      guest.invitationSent = dto.invitationSent;
    if (dto.rsvp !== undefined) guest.rsvp = dto.rsvp;
    if (dto.dietary !== undefined) guest.dietary = dto.dietary?.trim() ?? null;
    if (dto.notes !== undefined) guest.notes = dto.notes?.trim() ?? null;
    const persist = async (repository: Repository<Guest>) => {
      await this.validateInvitingOrganizer(
        eventId,
        dto.invitedByOrganizerId,
        repository,
      );
      return repository.update(
        { id: guest.id, eventId, version: guest.version },
        {
          parentId: guest.parentId,
          name: guest.name,
          email: guest.email,
          phone: guest.phone,
          groupName: guest.groupName,
          relationLabel: guest.relationLabel,
          invitedBySide: guest.invitedBySide,
          ...(dto.invitedByOrganizerId !== undefined && {
            invitedByOrganizerId: dto.invitedByOrganizerId,
          }),
          invitationSent: guest.invitationSent,
          rsvp: guest.rsvp,
          companions,
          companionNames,
          companionRsvps: resolveCompanionRsvps(
            companions,
            dto.companionRsvps,
            guest.companionRsvps,
          ),
          dietary: guest.dietary,
          notes: guest.notes,
          ...(dto.avatar && { avatar: normalizeAvatar(dto.avatar) }),
        },
      );
    };
    const affectsSeating =
      dto.rsvp !== undefined || dto.companions !== undefined;
    const registersGroup = this.groups.isCustom(dto.groupName);
    const result =
      affectsSeating || dto.invitedByOrganizerId || registersGroup
        ? await this.guests.manager.transaction(async (manager) => {
            await lockSeatingEvent(manager, eventId);
            const result = await persist(manager.getRepository(Guest));
            if (result.affected && registersGroup) {
              await this.groups.register(manager, eventId, [guest.groupName]);
            }
            if (
              affectsSeating &&
              result.affected &&
              (await manager.existsBy(SeatingAssignment, { guestId }))
            ) {
              if (guest.rsvp === RsvpStatus.DECLINED)
                await manager.delete(SeatingAssignment, { guestId });
              await advanceSeatingVersion(manager, eventId);
            }
            return result;
          })
        : await persist(this.guests);
    if (result.affected !== 1) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'GUEST_VERSION_CONFLICT',
        'El invitado cambió desde que lo abriste',
      );
    }
    return this.getForEvent(eventId, guestId);
  }

  async remove(userId: string, eventId: string, guestId: string) {
    await this.access.requireRole(eventId, userId, EventRole.EDITOR);
    await this.removeForEvent(eventId, guestId);
    return { message: 'Invitado eliminado' };
  }

  async removeForEvent(eventId: string, guestId: string): Promise<void> {
    await this.guests.manager.transaction(async (manager) => {
      await lockSeatingEvent(manager, eventId);
      const repository = manager.getRepository(Guest);
      const guest = await this.getForEvent(eventId, guestId, repository);
      const children = await repository.find({
        where: { eventId, parentId: guestId },
        select: { id: true, name: true },
      });
      if (children.length) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'GUEST_HAS_CHILDREN',
          'Reasigna las relaciones antes de eliminar este invitado',
          { children },
        );
      }
      if (await manager.existsBy(SeatingAssignment, { guestId }))
        await advanceSeatingVersion(manager, eventId);
      await repository.remove(guest);
    });
  }

  async exportCsv(userId: string, eventId: string): Promise<string> {
    await this.access.requireRole(eventId, userId, EventRole.VIEWER);
    const guests = await this.guests.find({
      where: { eventId, organizerOrder: IsNull() },
      relations: { invitedByOrganizer: true },
      order: { name: 'ASC' },
    });
    const status: Record<RsvpStatus, string> = {
      [RsvpStatus.CONFIRMED]: 'Confirmado',
      [RsvpStatus.PENDING]: 'Pendiente',
      [RsvpStatus.DECLINED]: 'No asiste',
    };
    const escape = (value: string | number | null) =>
      `"${String(value ?? '').replace(/"/g, '""')}"`;
    const rows = guests.map((guest) =>
      [
        guest.name,
        guest.email,
        guest.phone,
        guest.groupName,
        guest.relationLabel,
        guest.invitedByOrganizer?.name ?? '',
        status[guest.rsvp],
        guest.invitationSent ? 'Sí' : 'No',
        guest.companions,
        Array.from(
          { length: guest.companions },
          (_, index) =>
            `${guest.companionNames?.[index] || `Acompañante ${index + 1}`}: ${status[guest.companionRsvps?.[index] ?? RsvpStatus.PENDING]}`,
        ).join('; '),
        guest.dietary,
        guest.notes,
      ]
        .map(escape)
        .join(','),
    );
    return `\uFEFF${['Nombre', 'Correo', 'Teléfono', 'Grupo', 'Relación', 'Por parte de', 'Confirmación', 'Invitación enviada', 'Acompañantes', 'Estados de acompañantes', 'Alimentación', 'Notas'].map(escape).join(',')}\n${rows.join('\n')}`;
  }

  async guestLinks(userId: string, eventId: string, baseUrl: string) {
    await this.access.requireRole(eventId, userId, EventRole.VIEWER);
    const base = baseUrl.trim();
    if (!/^https?:\/\/.+/u.test(base)) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'INVALID_BASE_URL',
        'La URL debe empezar por http:// o https://',
      );
    }
    const guests = await this.guests.find({
      where: { eventId, organizerOrder: IsNull() },
      order: { name: 'ASC' },
    });
    const separator = base.endsWith('/') || base.endsWith('=') ? '' : '/';
    return guests.map((guest) => ({
      guestId: guest.id,
      name: guest.name,
      rsvp: guest.rsvp,
      link: `${base}${separator}${guest.id}`,
    }));
  }

  private async validateInvitingOrganizer(
    eventId: string,
    organizerId: string | null | undefined,
    repository: Repository<Guest>,
  ): Promise<void> {
    if (!organizerId) return;
    if (
      await repository.existsBy({
        id: organizerId,
        eventId,
        organizerOrder: Not(IsNull()),
      })
    )
      return;
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'INVALID_INVITING_ORGANIZER',
      'Elige una persona organizadora de este evento',
    );
  }

  private async validateParent(
    eventId: string,
    parentId: string | null,
    guestId?: string,
    repository = this.guests,
  ): Promise<void> {
    if (!parentId) return;
    if (parentId === guestId)
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'GUEST_TREE_CYCLE',
        'Un invitado no puede relacionarse consigo mismo',
      );
    let current = await repository.findOne({
      where: { id: parentId, eventId },
    });
    if (!current)
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'PARENT_NOT_IN_EVENT',
        'La relación no pertenece al evento',
      );
    const visited = new Set<string>();
    while (current) {
      if (current.id === guestId || visited.has(current.id)) {
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          'GUEST_TREE_CYCLE',
          'La relación crearía un ciclo en el árbol',
        );
      }
      visited.add(current.id);
      if (!current.parentId) break;
      current = await repository.findOne({
        where: { id: current.parentId, eventId },
      });
      if (!current) break;
    }
  }
}
