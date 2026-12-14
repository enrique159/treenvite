import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'node:crypto';
import { EntityManager, Repository } from 'typeorm';
import { EventRole } from '../common/domain.enums';
import { Event } from '../events/entities/event.entity';
import { EventAccessService } from '../events/event-access.service';
import { GuestGroup } from './entities/guest-group.entity';
import { Guest } from './entities/guest.entity';

const DEFAULT_GROUPS = [
  { name: 'Familia', color: '#DB2777' },
  { name: 'Amigos', color: '#2563EB' },
  { name: 'Trabajo', color: '#059669' },
  { name: 'Vecinos', color: '#D97706' },
  { name: 'Escuela', color: '#7C3AED' },
  { name: 'Comunidad', color: '#0891B2' },
  { name: 'Proveedores', color: '#B45309' },
  { name: 'Sin grupo', color: null },
] as const;
const CUSTOM_COLORS = [
  '#DC2626',
  '#4F46E5',
  '#65A30D',
  '#EA580C',
  '#C026D3',
  '#0F766E',
  '#9F1239',
  '#0369A1',
  '#854D0E',
  '#5B21B6',
  '#15803D',
  '#BE185D',
];

function groupKey(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFC')
    .toLocaleLowerCase('es');
}

const defaultNames = new Set(DEFAULT_GROUPS.map(({ name }) => groupKey(name)));

function nextColor(used: Set<string>): string {
  const available = CUSTOM_COLORS.find((color) => !used.has(color));
  if (available) return available;

  // Keep allocating colors after the curated palette is full.
  let index = used.size;
  for (;;) {
    const hue = (index * 137.508) % 360;
    const color = `hsl(${hue.toFixed(3)} 68% 43%)`;
    if (!used.has(color)) return color;
    index += 1;
  }
}

@Injectable()
export class GuestGroupsService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(GuestGroup)
    private readonly groups: Repository<GuestGroup>,
    private readonly access: EventAccessService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const rows = await this.groups.manager
      .getRepository(Guest)
      .createQueryBuilder('guest')
      .innerJoin(Event, 'event', 'event.id = guest.eventId')
      .select('guest.eventId', 'eventId')
      .addSelect('guest.groupName', 'name')
      .where('guest.organizerOrder IS NULL')
      .distinct()
      .orderBy('guest.eventId', 'ASC')
      .addOrderBy('guest.groupName', 'ASC')
      .getRawMany<{ eventId: string; name: string }>();
    const byEvent = new Map<string, string[]>();
    for (const { eventId, name } of rows) {
      if (!this.isCustom(name)) continue;
      const names = byEvent.get(eventId) ?? [];
      names.push(name);
      byEvent.set(eventId, names);
    }
    for (const [eventId, names] of byEvent) {
      await this.groups.manager.transaction(async (manager) => {
        const event = await manager.findOne(Event, {
          where: { id: eventId },
          select: { id: true },
          lock: { mode: 'pessimistic_write' },
        });
        if (event) await this.register(manager, eventId, names);
      });
    }
  }

  async list(userId: string, eventId: string) {
    await this.access.requireRole(eventId, userId, EventRole.VIEWER);
    const groups = await this.groups.find({
      where: { eventId },
      order: { name: 'ASC' },
    });
    const options = groups.map(({ name, color }) => ({ name, color }));
    return [...DEFAULT_GROUPS, ...options];
  }

  isCustom(name: string | null | undefined): boolean {
    const key = groupKey(name ?? '');
    return Boolean(key) && !defaultNames.has(key);
  }

  // Guest writes and backfill hold the event lock before reserving colors.
  async register(
    manager: EntityManager,
    eventId: string,
    names: (string | null | undefined)[],
  ): Promise<void> {
    const customNames = names.filter((name): name is string =>
      this.isCustom(name),
    );
    if (!customNames.length) return;

    const repository = manager.getRepository(GuestGroup);
    const groups = await repository.findBy({ eventId });
    const known = new Set(groups.map(({ nameKey }) => nameKey));
    const used = new Set(groups.map(({ color }) => color));
    const additions: GuestGroup[] = [];

    for (const value of customNames) {
      const name = value.trim().replace(/\s+/g, ' ');
      const nameKey = createHash('sha256').update(groupKey(name)).digest('hex');
      if (known.has(nameKey)) continue;
      const color = nextColor(used);
      additions.push(repository.create({ eventId, nameKey, name, color }));
      known.add(nameKey);
      used.add(color);
    }

    if (additions.length) await repository.insert(additions);
  }
}
