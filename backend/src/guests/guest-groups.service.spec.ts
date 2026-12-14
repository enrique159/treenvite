import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { EntityManager } from 'typeorm';
import { EventAccessService } from '../events/event-access.service';
import { GuestGroup } from './entities/guest-group.entity';
import { GuestGroupsService } from './guest-groups.service';

it('reuses saved colors and assigns distinct colors to new custom groups', async () => {
  const groups: Partial<GuestGroup>[] = [];
  const repository = {
    findBy: jest.fn().mockImplementation(() => Promise.resolve(groups)),
    find: jest.fn().mockImplementation(() => Promise.resolve(groups)),
    create: jest.fn((group: Partial<GuestGroup>) => group),
    insert: jest.fn((additions: Partial<GuestGroup>[]) => {
      groups.push(...additions);
      return Promise.resolve();
    }),
  };
  const module = await Test.createTestingModule({
    providers: [
      GuestGroupsService,
      { provide: getRepositoryToken(GuestGroup), useValue: repository },
      {
        provide: EventAccessService,
        useValue: { requireRole: jest.fn().mockResolvedValue('viewer') },
      },
    ],
  }).compile();
  const service = module.get(GuestGroupsService);
  const manager = {
    getRepository: () => repository,
  } as unknown as EntityManager;

  await service.register(manager, 'event-1', [
    '  Equipo   Azul ',
    'Familia',
    'Amigos',
    'Trabajo',
  ]);
  const original = groups[0]?.color;
  await service.register(manager, 'event-1', ['equipo azul', 'Equipo Rojo']);

  expect(groups.map(({ name }) => name)).toEqual([
    'Equipo Azul',
    'Equipo Rojo',
  ]);
  expect(groups[0]?.color).toBe(original);
  const tags = await service.list('user-1', 'event-1');
  const colors = tags
    .filter(({ color }) => color !== null)
    .map(({ color }) => color);
  expect(new Set(colors).size).toBe(colors.length);
  expect(tags).toContainEqual({ name: 'Equipo Azul', color: original });
});
