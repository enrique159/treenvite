import { HttpStatus } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ApiException } from '../common/api-exception';
import { EventAccessService } from '../events/event-access.service';
import { Guest } from './entities/guest.entity';
import { GuestGroupsService } from './guest-groups.service';
import { GuestsService } from './guests.service';
import { RelationSuggestionsService } from './relation-suggestions.service';

describe('GuestsService', () => {
  const repository = {
    manager: { transaction: jest.fn() },
    findOne: jest.fn(),
    existsBy: jest.fn(),
    find: jest.fn(),
    remove: jest.fn(),
    save: jest.fn(),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    create: jest.fn((value) => value),
  };
  const access = { requireRole: jest.fn().mockResolvedValue('editor') };
  const relationSuggestions = {
    resolve: jest.fn((_eventId: string, value: string) =>
      Promise.resolve(value),
    ),
  };
  let service: GuestsService;

  beforeEach(async () => {
    jest.clearAllMocks();
    repository.manager.transaction.mockImplementation(
      (operation: (manager: unknown) => Promise<unknown>) =>
        operation({
          findOne: jest.fn().mockResolvedValue({ id: 'event-1' }),
          getRepository: () => repository,
          existsBy: jest.fn().mockResolvedValue(false),
        }),
    );
    const module = await Test.createTestingModule({
      providers: [
        GuestsService,
        { provide: GuestGroupsService, useValue: { isCustom: () => false, register: jest.fn() } },
        { provide: getRepositoryToken(Guest), useValue: repository },
        { provide: EventAccessService, useValue: access },
        { provide: RelationSuggestionsService, useValue: relationSuggestions },
      ],
    }).compile();
    service = module.get(GuestsService);
  });

  it('persists blank contact details as null when creating a guest', async () => {
    await service.create('user-1', 'event-1', {
      name: 'Ana Pérez',
      email: '   ',
      phone: '',
    });

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({ email: null, phone: null, invitationSent: false }),
    );
  });

  it('only assigns an organizer belonging to the guest event', async () => {
    repository.existsBy
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const dto = { name: 'Ana Pérez', invitedByOrganizerId: 'organizer-1' };

    await expect(service.create('user-1', 'event-1', dto)).rejects.toThrow(
      'Elige una persona organizadora de este evento',
    );
    expect(repository.save).not.toHaveBeenCalled();

    await service.create('user-1', 'event-1', dto);
    expect(repository.existsBy).toHaveBeenLastCalledWith({
      id: 'organizer-1',
      eventId: 'event-1',
      organizerOrder: expect.anything(),
    });
    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        invitedByOrganizerId: 'organizer-1',
        parentId: null,
      }),
    );
  });

  it('updates the invitation status without changing it on unrelated edits', async () => {
    repository.findOne.mockResolvedValue({
      id: 'guest-1', eventId: 'event-1', version: 1, invitationSent: true,
    });
    await service.update('user-1', 'event-1', 'guest-1', { invitationSent: false, version: 1 });
    expect(repository.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'guest-1', version: 1 }),
      expect.objectContaining({ invitationSent: false }),
    );
    await service.update('user-1', 'event-1', 'guest-1', { name: 'Ana Pérez' });
    expect(repository.update).toHaveBeenLastCalledWith(
      expect.anything(), expect.objectContaining({ invitationSent: false }),
    );
  });

  it('normalizes non-empty contact details when creating a guest', async () => {
    await service.create('user-1', 'event-1', {
      name: 'Ana Pérez',
      email: '  ANA@EXAMPLE.COM  ',
      phone: '  6691234567  ',
    });

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'ana@example.com',
        phone: '6691234567',
      }),
    );
  });

  it('persists blank contact details as null when updating a guest', async () => {
    repository.findOne.mockResolvedValue({
      id: 'guest-1',
      eventId: 'event-1',
      email: 'ana@example.com',
      phone: '6691234567',
      version: 1,
    });

    await service.update('user-1', 'event-1', 'guest-1', {
      email: ' ',
      phone: '',
    });

    expect(repository.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'guest-1', version: 1 }),
      expect.objectContaining({ email: null, phone: null }),
    );
  });

  it('blocks deletion while the guest has children', async () => {
    repository.findOne.mockResolvedValue({ id: 'guest-1', eventId: 'event-1' });
    repository.find.mockResolvedValue([{ id: 'child-1', name: 'Hija' }]);

    await expect(
      service.remove('user-1', 'event-1', 'guest-1'),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    } as Partial<ApiException>);
    expect(repository.remove).not.toHaveBeenCalled();
  });

  it('removes a leaf guest', async () => {
    const guest = { id: 'guest-1', eventId: 'event-1' };
    repository.findOne.mockResolvedValue(guest);
    repository.find.mockResolvedValue([]);

    await expect(
      service.remove('user-1', 'event-1', 'guest-1'),
    ).resolves.toEqual({ message: 'Invitado eliminado' });
    expect(repository.remove).toHaveBeenCalledWith(guest);
  });

  it('rejects a parent that belongs to another event', async () => {
    repository.findOne
      .mockResolvedValueOnce({
        id: 'guest-1',
        eventId: 'event-1',
        parentId: null,
        version: 1,
      })
      .mockResolvedValueOnce(null);

    await expect(
      service.update('user-1', 'event-1', 'guest-1', {
        parentId: 'outside-parent',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'PARENT_NOT_IN_EVENT' }),
    });
  });

  it('builds one link per guest with only name, rsvp and link', async () => {
    repository.find.mockResolvedValue([
      { id: 'guest-1', name: 'Ana Pérez', rsvp: 'confirmed' },
      { id: 'guest-2', name: 'Jorge Díaz', rsvp: 'pending' },
    ]);

    await expect(
      service.guestLinks('user-1', 'event-1', 'https://fiesta.example/invitacion'),
    ).resolves.toEqual([
      {
        guestId: 'guest-1',
        name: 'Ana Pérez',
        rsvp: 'confirmed',
        link: 'https://fiesta.example/invitacion/guest-1',
      },
      {
        guestId: 'guest-2',
        name: 'Jorge Díaz',
        rsvp: 'pending',
        link: 'https://fiesta.example/invitacion/guest-2',
      },
    ]);
    expect(access.requireRole).toHaveBeenCalledWith('event-1', 'user-1', 'viewer');
  });

  it('concatenates the guest id without doubling separators', async () => {
    repository.find.mockResolvedValue([{ id: 'guest-1', name: 'Ana', rsvp: 'pending' }]);

    await expect(
      service.guestLinks('user-1', 'event-1', 'https://fiesta.example/invitacion/'),
    ).resolves.toEqual([
      {
        guestId: 'guest-1',
        name: 'Ana',
        rsvp: 'pending',
        link: 'https://fiesta.example/invitacion/guest-1',
      },
    ]);
    await expect(
      service.guestLinks('user-1', 'event-1', 'https://fiesta.example/invitacion?guest='),
    ).resolves.toEqual([
      {
        guestId: 'guest-1',
        name: 'Ana',
        rsvp: 'pending',
        link: 'https://fiesta.example/invitacion?guest=guest-1',
      },
    ]);
  });

  it('rejects a base url without http(s)', async () => {
    await expect(service.guestLinks('user-1', 'event-1', 'nota-una-url')).rejects.toMatchObject(
      {
        response: expect.objectContaining({ code: 'INVALID_BASE_URL' }),
      },
    );
    expect(repository.find).not.toHaveBeenCalled();
  });

  it('rejects reparenting below one of its descendants', async () => {
    repository.findOne
      .mockResolvedValueOnce({
        id: 'guest-1',
        eventId: 'event-1',
        parentId: null,
        version: 1,
      })
      .mockResolvedValueOnce({
        id: 'child-1',
        eventId: 'event-1',
        parentId: 'guest-1',
      })
      .mockResolvedValueOnce({
        id: 'guest-1',
        eventId: 'event-1',
        parentId: null,
      });

    await expect(
      service.update('user-1', 'event-1', 'guest-1', { parentId: 'child-1' }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'GUEST_TREE_CYCLE' }),
    });
  });
});
