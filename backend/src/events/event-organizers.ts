import { HttpStatus } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { ApiException } from '../common/api-exception';
import { Guest } from '../guests/entities/guest.entity';

export async function syncEventOrganizers(
  manager: EntityManager,
  eventId: string,
  names: string[],
  origins?: (number | null)[],
): Promise<void> {
  const guests = manager.getRepository(Guest);
  const existing = await guests
    .createQueryBuilder('guest')
    .where('guest.eventId = :eventId', { eventId })
    .andWhere('guest.organizerOrder IS NOT NULL')
    .orderBy('guest.organizerOrder', 'ASC')
    .setLock('pessimistic_write')
    .getMany();
  const available = new Set(existing);
  const matching = names.map((name) => {
    if (origins) return undefined;
    const match = [...available].find((guest) => guest.name === name);
    if (match) available.delete(match);
    return match;
  });

  if (origins && origins.length !== names.length) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'INVALID_ORGANIZER_ORDER',
      'La lista de organizadores es inválida',
    );
  }
  const roots = names.map((name, index) => {
    const origin = origins ? origins[index] : index;
    const matched =
      matching[index] ??
      [...available].find((guest) => guest.organizerOrder === origin);
    if (origins && origin !== null && !matched) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'INVALID_ORGANIZER_ORDER',
        'La lista de organizadores es inválida',
      );
    }
    if (matched) available.delete(matched);
    return guests.create({
      id: matched?.id,
      eventId,
      name,
      organizerOrder: index,
      relationLabel: 'Organizador',
    });
  });

  if (available.size) {
    const removed = In([...available].map(({ id }) => id));
    await guests.update({ eventId, parentId: removed }, { parentId: null });
    await guests.update(
      { eventId, invitedByOrganizerId: removed },
      { invitedByOrganizerId: null },
    );
    await guests.delete({ eventId, id: removed });
  }
  if (roots.length) await guests.save(roots);
}
