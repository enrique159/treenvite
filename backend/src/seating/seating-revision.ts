import type { EntityManager } from 'typeorm';
import { Event } from '../events/entities/event.entity';
import { ApiException } from '../common/api-exception';
import { SeatingRevision } from './seating.entities';

export async function lockSeatingEvent(manager: EntityManager, id: string) {
  const event = await manager.findOne(Event, {
    where: { id },
    select: { id: true },
    lock: { mode: 'pessimistic_write' },
  });
  if (!event)
    throw new ApiException(404, 'EVENT_NOT_FOUND', 'El evento no existe');
}
export async function seatingVersion(manager: EntityManager, eventId: string) {
  return (await manager.findOneBy(SeatingRevision, { eventId }))?.version ?? 0;
}
export async function advanceSeatingVersion(
  manager: EntityManager,
  eventId: string,
) {
  const version = (await seatingVersion(manager, eventId)) + 1;
  await manager.save(SeatingRevision, { eventId, version });
  return version;
}
