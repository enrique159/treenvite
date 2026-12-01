import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import { ApiException } from '../common/api-exception';
import { EventRole, RsvpStatus } from '../common/domain.enums';
import { EventAccessService } from '../events/event-access.service';
import { Guest } from '../guests/entities/guest.entity';
import {
  SeatingAssignment,
  SeatingObject,
  SeatingSpace,
} from './seating.entities';
import {
  AssignmentDto,
  GuestSeating,
  isTable,
  ObjectDto,
  SpaceDto,
  TablesQuery,
} from './seating.dto';
import {
  advanceSeatingVersion,
  lockSeatingEvent,
  seatingVersion,
} from './seating-revision';

const missing = () =>
  new ApiException(
    404,
    'SEATING_NOT_FOUND',
    'El elemento no existe en este evento',
  );
function conflict(message: string) {
  return new ApiException(409, 'SEATING_CONFLICT', message);
}
function imageMime(buffer?: Buffer) {
  if (buffer?.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
    return 'image/png';
  if (buffer?.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')))
    return 'image/jpeg';
  if (
    buffer?.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  )
    return 'image/webp';
  throw new ApiException(
    400,
    'INVALID_SEATING_IMAGE',
    'Elige una imagen PNG, JPEG o WebP',
  );
}
function occupants(rows: SeatingAssignment[]) {
  return rows.map(({ guestId, seat, guest }) => ({
    guestId,
    name: guest.name,
    seat,
    companions: guest.companions,
    places: 1 + guest.companions,
  }));
}

@Injectable()
export class SeatingService {
  constructor(
    private readonly db: DataSource,
    private readonly access: EventAccessService,
  ) {}

  private async mutate(
    userId: string,
    eventId: string,
    expected: number,
    change: (manager: EntityManager) => Promise<string | void>,
  ) {
    await this.access.requireRole(eventId, userId, EventRole.EDITOR);
    return this.db.transaction(async (manager) => {
      await lockSeatingEvent(manager, eventId);
      if ((await seatingVersion(manager, eventId)) !== expected)
        throw new ApiException(
          409,
          'SEATING_VERSION_CONFLICT',
          'El plano cambió. Revisa la versión actual antes de volver a guardar.',
        );
      const id = await change(manager);
      return { id, version: await advanceSeatingVersion(manager, eventId) };
    });
  }
  private async space(manager: EntityManager, eventId: string, id: string) {
    const space = await manager.findOneBy(SeatingSpace, { eventId, id });
    if (!space) throw missing();
    return space;
  }
  private async object(manager: EntityManager, eventId: string, id: string) {
    const item = await manager.findOne(SeatingObject, {
      where: { id, space: { eventId } },
      relations: { space: true },
    });
    if (!item) throw missing();
    return item;
  }
  async workspace(userId: string, eventId: string) {
    await this.access.requireRole(eventId, userId, EventRole.VIEWER);
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const version = await seatingVersion(manager, eventId);
      const spaces = await manager.find(SeatingSpace, {
        where: { eventId },
        order: { name: 'ASC', id: 'ASC' },
      });
      const objects = await manager.find(SeatingObject, {
        where: { space: { eventId } },
        order: { name: 'ASC', id: 'ASC' },
      });
      const assignments = await manager.find(SeatingAssignment, {
        where: { guest: { eventId } },
      });
      const guests = await manager.find(Guest, {
        where: { eventId, organizerOrder: IsNull() },
        select: { id: true, name: true, companions: true, rsvp: true },
        order: { name: 'ASC', id: 'ASC' },
      });
      return { version, spaces, objects, assignments, guests };
    });
  }
  saveSpace(
    userId: string,
    eventId: string,
    id: string | null,
    { version, ...data }: SpaceDto,
  ) {
    return this.mutate(userId, eventId, version, async (manager) => {
      if (id) {
        await this.space(manager, eventId, id);
        const items = await manager.findBy(SeatingObject, { spaceId: id });
        if (items.some((item) => item.x > data.width || item.y > data.height))
          throw conflict(
            'Mueve los elementos que quedarían fuera del espacio.',
          );
        await manager.update(SeatingSpace, id, data);
        return id;
      }
      return (await manager.save(SeatingSpace, { ...data, eventId })).id;
    });
  }
  deleteSpace(userId: string, eventId: string, id: string, version: number) {
    return this.mutate(userId, eventId, version, async (manager) => {
      await this.space(manager, eventId, id);
      await manager.delete(SeatingSpace, id);
    });
  }
  saveImage(
    userId: string,
    eventId: string,
    id: string,
    version: number,
    file?: Buffer,
  ) {
    const imageType = imageMime(file);
    return this.mutate(userId, eventId, version, async (manager) => {
      await this.space(manager, eventId, id);
      await manager.update(SeatingSpace, id, {
        image: file,
        imageType,
        imageKey: randomUUID(),
      });
    });
  }
  async image(userId: string, eventId: string, id: string) {
    await this.access.requireRole(eventId, userId, EventRole.VIEWER);
    const space = await this.db.manager.findOne(SeatingSpace, {
      where: { id, eventId },
      select: { image: true, imageType: true },
    });
    if (!space?.image || !space.imageType) throw missing();
    return { buffer: space.image, type: space.imageType };
  }
  saveObject(
    userId: string,
    eventId: string,
    spaceId: string,
    id: string | null,
    { version, ...data }: ObjectDto,
  ) {
    return this.mutate(userId, eventId, version, async (manager) => {
      const space = await this.space(manager, eventId, spaceId);
      if (data.x > space.width || data.y > space.height)
        throw conflict(
          'El centro del elemento debe quedar dentro del espacio.',
        );
      if (isTable(data.kind) !== data.capacity > 0)
        throw conflict(
          'Configura al menos una plaza por mesa y cero para el mobiliario.',
        );
      if (
        (data.shape === 'round' || data.shape === 'square') &&
        data.width !== data.height
      )
        throw conflict('Esta forma requiere el mismo ancho y largo.');
      if (id) {
        const item = await manager.findOneBy(SeatingObject, { id, spaceId });
        if (!item) throw missing();
        if (item.kind !== data.kind)
          throw conflict('El tipo del elemento no se puede cambiar.');
        if (data.capacity < item.capacity) {
          const rows = await manager.find(SeatingAssignment, {
            where: { tableId: id },
            relations: { guest: true },
          });
          const people = occupants(rows);
          if (
            people.some((p) => (p.seat ?? 0) > data.capacity) ||
            people.reduce((n, p) => n + p.places, 0) > data.capacity
          ) {
            throw conflict(
              'Reubica las reservas o las sillas fuera de la nueva capacidad: ' +
                people
                  .map(
                    (p) => p.name + (p.seat ? ' (silla ' + p.seat + ')' : ''),
                  )
                  .join(', '),
            );
          }
        }
        await manager.update(SeatingObject, id, data);
        return id;
      }
      return (await manager.save(SeatingObject, { ...data, spaceId })).id;
    });
  }
  deleteObject(userId: string, eventId: string, id: string, version: number) {
    return this.mutate(userId, eventId, version, async (manager) => {
      await this.object(manager, eventId, id);
      await manager.delete(SeatingObject, id);
    });
  }
  assign(
    userId: string,
    eventId: string,
    guestId: string,
    { version, tableId, seat }: AssignmentDto,
  ) {
    return this.mutate(userId, eventId, version, async (manager) => {
      const guest = await manager.findOneBy(Guest, {
        id: guestId,
        eventId,
        organizerOrder: IsNull(),
      });
      if (!guest) throw missing();
      if (!tableId) {
        if (seat !== null)
          throw conflict('Selecciona una mesa para asignar una silla.');
        await manager.delete(SeatingAssignment, { guestId });
        return;
      }
      const table = await this.object(manager, eventId, tableId);
      if (!isTable(table.kind) || guest.rsvp === RsvpStatus.DECLINED)
        throw conflict(
          'Sólo puedes ubicar grupos pendientes o confirmados en una mesa.',
        );
      const rows = await manager.find(SeatingAssignment, {
        where: { tableId },
        relations: { guest: true },
      });
      const others = rows.filter((row) => row.guestId !== guestId);
      if (
        seat !== null &&
        (seat > table.capacity || others.some((row) => row.seat === seat))
      )
        throw conflict('Elige una silla disponible en esta mesa.');
      if (
        !rows.some((row) => row.guestId === guestId) &&
        others.reduce((n, row) => n + 1 + row.guest.companions, 0) +
          1 +
          guest.companions >
          table.capacity
      )
        throw conflict('La mesa no tiene cupo para todo el grupo.');
      await manager.save(SeatingAssignment, { guestId, tableId, seat });
    });
  }
  async guestSeating(eventId: string, guestIds: string[]) {
    const result = new Map<string, GuestSeating>();
    if (!guestIds.length) return result;
    const rows = await this.db.manager.find(SeatingAssignment, {
      where: { guestId: In(guestIds), table: { space: { eventId } } },
      relations: { table: { space: true } },
    });
    for (const { guestId, table, seat } of rows)
      result.set(guestId, {
        spaceId: table.spaceId,
        spaceName: table.space.name,
        tableId: table.id,
        tableName: table.name,
        seat,
      });
    return result;
  }
  private tableSummary(table: SeatingObject, occupied: number) {
    return {
      id: table.id,
      name: table.name,
      spaceId: table.spaceId,
      spaceName: table.space.name,
      shape: table.shape,
      capacity: table.capacity,
      occupied,
      available: Math.max(0, table.capacity - occupied),
      overflow: Math.max(0, occupied - table.capacity),
    };
  }
  async tables(eventId: string, { spaceId, page, limit }: TablesQuery) {
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const [tables, total] = await manager.findAndCount(SeatingObject, {
        where: {
          space: { eventId },
          ...(spaceId && { spaceId }),
          kind: In(['table', 'couple']),
        },
        relations: { space: true },
        order: { name: 'ASC', id: 'ASC' },
        skip: (page - 1) * limit,
        take: limit,
      });
      const rows = tables.length
        ? await manager.find(SeatingAssignment, {
            where: { tableId: In(tables.map((t) => t.id)) },
            relations: { guest: true },
            select: { guest: { id: true, companions: true } },
          })
        : [];
      const occupied = new Map<string, number>();
      for (const row of rows)
        occupied.set(
          row.tableId,
          (occupied.get(row.tableId) ?? 0) + 1 + row.guest.companions,
        );
      return {
        items: tables.map((table) =>
          this.tableSummary(table, occupied.get(table.id) ?? 0),
        ),
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      };
    });
  }
  async table(eventId: string, id: string) {
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const table = await this.object(manager, eventId, id);
      if (!isTable(table.kind)) throw missing();
      const rows = await manager.find(SeatingAssignment, {
        where: { tableId: id },
        relations: { guest: true },
        order: { seat: 'ASC', guestId: 'ASC' },
      });
      return {
        ...this.tableSummary(
          table,
          rows.reduce((total, row) => total + 1 + row.guest.companions, 0),
        ),
        assignments: occupants(rows),
      };
    });
  }
}
