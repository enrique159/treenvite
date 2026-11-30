import './load-test-env';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { ApiTokensService } from '../src/api-tokens/api-tokens.service';
import { ApiToken } from '../src/api-tokens/entities/api-token.entity';
import {
  ApiTokenPermission,
  EventRole,
  EventStatus,
  RsvpStatus,
} from '../src/common/domain.enums';
import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import { UpdateEventDto } from '../src/events/dto/event.dto';
import { Event } from '../src/events/entities/event.entity';
import { EventsService } from '../src/events/events.service';
import {
  GuestListQueryDto,
  UpdateGuestTreePositionDto,
} from '../src/guests/dto/guest.dto';
import { Guest } from '../src/guests/entities/guest.entity';
import { GuestsService } from '../src/guests/guests.service';
import { IntegrationsModule } from '../src/integrations/integrations.module';
import { EventMember } from '../src/members/entities/event-member.entity';
import { User } from '../src/users/entities/user.entity';

jest.setTimeout(30_000);

const hasTestDatabase = Boolean(
  process.env.TEST_DB_HOST &&
  process.env.TEST_DB_NAME &&
  process.env.TEST_DB_USER,
);
const describeWithDatabase = hasTestDatabase ? describe : describe.skip;

describeWithDatabase('Treenvite API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();
  });

  afterAll(async () => app?.close());

  it('creates the synchronized schema and responds to health checks', async () => {
    await request(app.getHttpServer())
      .get('/api/v1')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual(
          expect.objectContaining({ status: 'ok', service: 'treenvite-api' }),
        );
      });
  });

  it('persists guest avatars and keeps tree positions separate from guest edits', async () => {
    const validation = new ValidationPipe({ transform: true, whitelist: true });
    const metadata = {
      type: 'body' as const,
      metatype: UpdateGuestTreePositionDto,
    };
    await expect(
      validation.transform({ x: '-32', y: 240 }, metadata),
    ).rejects.toThrow();
    await expect(
      validation.transform({ x: -32, y: 240.5 }, metadata),
    ).rejects.toThrow();

    const users = app.get<Repository<User>>(getRepositoryToken(User));
    const eventRows = app.get<Repository<Event>>(getRepositoryToken(Event));
    const guestRows = app.get<Repository<Guest>>(getRepositoryToken(Guest));
    const members = app.get<Repository<EventMember>>(
      getRepositoryToken(EventMember),
    );
    const events = app.get(EventsService);
    const guests = app.get(GuestsService);
    const owner = await users.save({
      name: 'Cuenta de prueba',
      email: `tree-layout-${Date.now()}@example.com`,
    });
    const viewer = await users.save({
      name: 'Observador de prueba',
      email: `tree-viewer-${Date.now()}@example.com`,
    });
    const event = await events.create(owner.id, {
      name: 'Cena de prueba',
      type: 'Cena',
      startsAt: '2027-04-12T18:00:00Z',
      location: 'Mazatlán',
      organizadores: ['Organización'],
    });
    try {
      await members.save({
        eventId: event.id,
        userId: viewer.id,
        role: EventRole.VIEWER,
      });
      const organizer = (await guests.tree(owner.id, event.id)).find(
        (guest) => guest.organizerOrder === 0,
      )!;
      const guest = await guests.create(owner.id, event.id, {
        name: 'Invitada',
        parentId: organizer.id,
      });
      expect(guest.avatar).toEqual({
        mode: 'initials',
        color: expect.stringMatching(/^#[A-F0-9]{6}$/),
      });
      expect(
        (await guests.getForEvent(event.id, guest.id)).treePosition,
      ).toBeNull();

      const position = { x: -32, y: 240 };
      await expect(
        guests.updateTreePosition(viewer.id, event.id, guest.id, position),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        guests.updateTreePosition(owner.id, event.id, organizer.id, position),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        guests.updateTreePosition(owner.id, event.id, guest.id, position),
      ).resolves.toEqual(position);
      await expect(
        guests.updateTreePosition(owner.id, event.id, guest.id, position),
      ).resolves.toEqual(position);
      const restored = (await guests.tree(viewer.id, event.id)).find(
        ({ id }) => id === guest.id,
      );
      expect(restored).toMatchObject({
        treePosition: position,
        parentId: organizer.id,
        avatar: guest.avatar,
        version: guest.version,
        updatedAt: guest.updatedAt,
      });

      const edited = await guests.update(owner.id, event.id, guest.id, {
        name: 'Invitada editada',
        version: guest.version,
      });
      expect(edited.treePosition).toEqual(position);
      expect(edited.avatar).toEqual(guest.avatar);

      const avatar = { color: '#123456', mode: 'icon', icon: 'star' } as const;
      await guests.update(owner.id, event.id, guest.id, {
        avatar,
        version: edited.version,
      });
      expect(await guests.getForEvent(event.id, guest.id)).toMatchObject({
        avatar,
        treePosition: position,
      });
    } finally {
      await guestRows.update({ eventId: event.id }, { parentId: null });
      await eventRows.delete(event.id);
      await users.delete([owner.id, viewer.id]);
    }
  });

  it('persists companion names and keeps them aligned with the number of seats', async () => {
    const users = app.get<Repository<User>>(getRepositoryToken(User));
    const eventRows = app.get<Repository<Event>>(getRepositoryToken(Event));
    const events = app.get(EventsService);
    const guests = app.get(GuestsService);
    const owner = await users.save({
      name: 'Cuenta de prueba',
      email: `companions-${Date.now()}@example.com`,
    });
    const event = await events.create(owner.id, {
      name: 'Cena de prueba',
      type: 'Cena',
      startsAt: '2027-04-12T18:00:00Z',
      location: 'Mazatlán',
      organizadores: ['Organización'],
    });
    try {
      const guest = await guests.create(owner.id, event.id, {
        name: 'Ana Pérez',
        companions: 3,
        companionNames: ['', '  María López  ', 'Jorge Díaz'],
      });
      await expect(
        guests.getForEvent(event.id, guest.id),
      ).resolves.toMatchObject({
        companions: 3,
        companionNames: ['', 'María López', 'Jorge Díaz'],
      });
      await expect(
        guests.updateForEvent(event.id, guest.id, {
          notes: 'Llegan juntos',
          version: guest.version,
        }),
      ).resolves.toMatchObject({
        companionNames: ['', 'María López', 'Jorge Díaz'],
      });
      await expect(
        guests.updateForEvent(event.id, guest.id, { companions: 2 }),
      ).resolves.toMatchObject({
        companions: 2,
        companionNames: ['', 'María López'],
      });
      await expect(
        guests.updateForEvent(event.id, guest.id, {
          companions: 1,
          companionNames: ['María López', 'Jorge Díaz'],
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'TOO_MANY_COMPANION_NAMES' }),
      });
      await expect(
        guests.updateForEvent(event.id, guest.id, { companions: 0 }),
      ).resolves.toMatchObject({ companions: 0, companionNames: null });
    } finally {
      await eventRows.delete(event.id);
      await users.delete(owner.id);
    }
  });

  it('stores organizer names and preserves their guest branches across edits', async () => {
    const validation = new ValidationPipe({ transform: true, whitelist: true });
    const metadata = { type: 'body' as const, metatype: UpdateEventDto };
    await expect(
      validation.transform({ organizadores: [' Patricia '] }, metadata),
    ).resolves.toMatchObject({ organizadores: ['Patricia'] });
    await expect(
      validation.transform({ organizadores: [42] }, metadata),
    ).rejects.toThrow();
    await expect(
      validation.transform({ organizadores: 'Patricia' }, metadata),
    ).rejects.toThrow();

    const users = app.get<Repository<User>>(getRepositoryToken(User));
    const eventRows = app.get<Repository<Event>>(getRepositoryToken(Event));
    const guestRows = app.get<Repository<Guest>>(getRepositoryToken(Guest));
    const events = app.get(EventsService);
    const guests = app.get(GuestsService);
    const owner = await users.save({
      name: 'Cuenta de prueba',
      email: `organizers-${Date.now()}@example.com`,
    });
    const event = await events.create(owner.id, {
      name: 'Cena de prueba',
      type: 'Cena',
      startsAt: '2027-04-12T18:00:00Z',
      location: 'Mazatlán',
      organizadores: ['Patricia', 'Álex'],
    });
    try {
      expect((await events.get(owner.id, event.id)).organizadores).toEqual([
        'Patricia',
        'Álex',
      ]);
      const tree = await guests.tree(owner.id, event.id);
      const first = tree.find((guest) => guest.organizerOrder === 0)!;
      const second = tree.find((guest) => guest.organizerOrder === 1)!;
      const one = await guests.create(owner.id, event.id, {
        name: 'Invitada asociada',
        parentId: first.id,
      });
      const two = await guests.create(owner.id, event.id, {
        name: 'Invitado asociado',
        parentId: second.id,
      });
      const nested = await guests.create(owner.id, event.id, {
        name: 'Invitada descendiente',
        parentId: two.id,
      });
      expect(
        (await guests.listForEvent(event.id, new GuestListQueryDto())).total,
      ).toBe(3);
      expect(await guests.exportCsv(owner.id, event.id)).not.toContain(
        'Patricia',
      );
      await expect(guests.remove(owner.id, event.id, first.id)).rejects.toThrow(
        'El invitado no existe',
      );

      const changed = await events.update(owner.id, event.id, {
        version: event.version,
        organizadores: ['Patricia Pérez'],
        organizerOrigins: [0],
      });
      expect(changed.organizadores).toEqual(['Patricia Pérez']);
      expect(await guests.tree(owner.id, event.id)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: first.id,
            name: 'Patricia Pérez',
            organizerOrder: 0,
          }),
          expect.objectContaining({ id: one.id, parentId: first.id }),
          expect.objectContaining({ id: two.id, parentId: null }),
          expect.objectContaining({ id: nested.id, parentId: two.id }),
        ]),
      );
      const cleared = await events.update(owner.id, event.id, {
        version: changed.version,
        organizadores: null,
        organizerOrigins: [],
      });
      expect(cleared.organizadores).toBeNull();
      expect(await guests.getForEvent(event.id, one.id)).toMatchObject({
        parentId: null,
      });
      expect(await guests.tree(owner.id, event.id)).toHaveLength(3);
    } finally {
      await guestRows.update({ eventId: event.id }, { parentId: null });
      await eventRows.delete(event.id);
      await users.delete(owner.id);
    }
  });

  it('preserves wedding couple data while letting guests join an organizer branch', async () => {
    const users = app.get<Repository<User>>(getRepositoryToken(User));
    const events = app.get(EventsService);
    const guests = app.get(GuestsService);
    const guestRows = app.get<Repository<Guest>>(getRepositoryToken(Guest));
    const eventRows = app.get<Repository<Event>>(getRepositoryToken(Event));
    const owner = await users.save({
      name: 'Cuenta de prueba',
      email: `wedding-${Date.now()}@example.com`,
    });
    const event = await events.create(owner.id, {
      name: 'Boda de prueba',
      type: 'Boda',
      startsAt: '2027-04-12T18:00:00Z',
      location: 'Mazatlán',
      organizadores: ['Organización'],
    });
    try {
      const first = await guests.create(owner.id, event.id, {
        name: 'Primera persona',
      });
      const second = await guests.create(owner.id, event.id, {
        name: 'Segunda persona',
        parentId: first.id,
      });
      const related = await guests.create(owner.id, event.id, {
        name: 'Persona relacionada',
        parentId: second.id,
      });
      const assigned = await guests.setWeddingCouple(owner.id, event.id, {
        firstGuestId: first.id,
        secondGuestId: second.id,
      });
      expect(assigned).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: first.id,
            weddingPartner: 1,
            parentId: null,
          }),
          expect.objectContaining({
            id: second.id,
            weddingPartner: 2,
            parentId: null,
          }),
          expect.objectContaining({
            id: related.id,
            weddingPartner: null,
            parentId: second.id,
          }),
        ]),
      );
      const organizer = assigned.find((guest) => guest.organizerOrder === 0)!;
      await expect(
        guests.update(owner.id, event.id, second.id, {
          parentId: organizer.id,
        }),
      ).resolves.toMatchObject({ parentId: organizer.id, weddingPartner: 2 });
      await expect(
        guests.getForEvent(event.id, related.id),
      ).resolves.toMatchObject({ parentId: second.id });
      await expect(
        guests.setWeddingCouple(owner.id, event.id, {
          firstGuestId: second.id,
          secondGuestId: event.id,
        }),
      ).rejects.toThrow('debe pertenecer');
      expect(
        (await guests.getForEvent(event.id, first.id)).weddingPartner,
      ).toBe(1);
      expect((await guests.getForEvent(event.id, second.id)).parentId).toBe(
        organizer.id,
      );
      const restored = await guests.setWeddingCouple(owner.id, event.id, {
        firstGuestId: first.id,
        secondGuestId: second.id,
      });
      expect(
        restored.find((guest) => guest.id === second.id)?.parentId,
      ).toBeNull();
      const swapped = await guests.setWeddingCouple(owner.id, event.id, {
        firstGuestId: second.id,
        secondGuestId: first.id,
      });
      expect(
        swapped.find((guest) => guest.id === second.id)?.weddingPartner,
      ).toBe(1);
      await events.update(owner.id, event.id, {
        type: 'Cena',
        version: event.version,
      });
      expect(
        (await guests.tree(owner.id, event.id)).every(
          (guest) => guest.weddingPartner === null,
        ),
      ).toBe(true);
      await expect(
        guests.setWeddingCouple(owner.id, event.id, {
          firstGuestId: first.id,
          secondGuestId: second.id,
        }),
      ).rejects.toThrow('sólo se puede definir en una boda');
    } finally {
      await guestRows.update({ eventId: event.id }, { parentId: null });
      await eventRows.delete(event.id);
      await users.delete(owner.id);
    }
  });

  it('registers an account', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .set('Origin', 'http://localhost:5173')
      .send({
        name: 'Prueba Treenvite',
        email: `test-${Date.now()}@example.com`,
        password: 'correct-horse-123',
      })
      .expect(201);
  });

  it('builds an isolated OpenAPI contract for integration routes', () => {
    const config = new DocumentBuilder()
      .setTitle('Treenvite integrations')
      .addBearerAuth({ type: 'http', scheme: 'bearer' }, 'api-token')
      .build();
    const document = SwaggerModule.createDocument(app, config, {
      include: [IntegrationsModule],
    });
    const paths = Object.keys(document.paths);

    expect(paths).toEqual(
      expect.arrayContaining([
        '/api/v1/integrations/guests',
        '/api/v1/integrations/guests/{guestId}',
      ]),
    );
    expect(paths.some((path) => path.includes('/auth/'))).toBe(false);
    expect(document.components?.securitySchemes).toHaveProperty('api-token');
  });

  it('lists, reads and updates guests with event-scoped API tokens', async () => {
    const users = app.get<Repository<User>>(getRepositoryToken(User));
    const events = app.get<Repository<Event>>(getRepositoryToken(Event));
    const guests = app.get<Repository<Guest>>(getRepositoryToken(Guest));
    const apiTokenEntities = app.get<Repository<ApiToken>>(
      getRepositoryToken(ApiToken),
    );
    const apiTokens = app.get(ApiTokensService);
    const owner = await users.save(
      users.create({
        name: 'Propietario API',
        email: `api-owner-${Date.now()}@example.com`,
        avatarUrl: null,
        emailVerifiedAt: new Date(),
      }),
    );
    const event = await events.save(
      events.create({
        ownerId: owner.id,
        name: 'Evento API',
        type: 'Boda',
        startsAt: new Date('2027-01-01T20:00:00.000Z'),
        location: 'Mazatlán',
        status: EventStatus.ACTIVE,
        color: '#e96f51',
      }),
    );
    const guest = await guests.save(
      guests.create({
        eventId: event.id,
        parentId: null,
        name: 'Invitada API',
        email: 'guest@example.com',
        phone: null,
        groupName: 'Amistades',
        relationLabel: 'Amistad',
        invitedBySide: null,
        rsvp: RsvpStatus.PENDING,
        companions: 0,
        dietary: null,
        notes: null,
      }),
    );
    const writable = await apiTokens.create(owner.id, event.id, {
      name: 'E2E writable',
      permission: ApiTokenPermission.READ_WRITE,
    });

    await request(app.getHttpServer())
      .get('/api/v1/integrations/guests?page=1&limit=10')
      .set('Authorization', `Bearer ${writable.token}`)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual(
          expect.objectContaining({
            page: 1,
            limit: 10,
            total: 1,
            totalPages: 1,
            items: [expect.objectContaining({ id: guest.id })],
          }),
        );
      });

    await request(app.getHttpServer())
      .get(`/api/v1/integrations/guests/${guest.id}`)
      .set('Authorization', `Bearer ${writable.token}`)
      .expect(200)
      .expect(({ body }) => expect(body.id).toBe(guest.id));

    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/integrations/guests/${guest.id}`)
      .set('Authorization', `Bearer ${writable.token}`)
      .send({
        rsvp: RsvpStatus.CONFIRMED,
        companions: 1,
        version: guest.version,
      })
      .expect(200);
    expect(updated.body).toEqual(
      expect.objectContaining({ rsvp: RsvpStatus.CONFIRMED, companions: 1 }),
    );

    await request(app.getHttpServer())
      .patch(`/api/v1/integrations/guests/${guest.id}`)
      .set('Authorization', `Bearer ${writable.token}`)
      .send({ notes: 'Versión anterior', version: guest.version })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('GUEST_VERSION_CONFLICT'));

    const readOnly = await apiTokens.create(owner.id, event.id, {
      name: 'E2E read only',
      permission: ApiTokenPermission.READ,
    });
    await request(app.getHttpServer())
      .patch(`/api/v1/integrations/guests/${guest.id}`)
      .set('Authorization', `Bearer ${readOnly.token}`)
      .send({ notes: 'Sin permiso', version: updated.body.version })
      .expect(403);

    await apiTokens.revoke(owner.id, event.id, writable.id);
    await request(app.getHttpServer())
      .get('/api/v1/integrations/guests')
      .set('Authorization', `Bearer ${writable.token}`)
      .expect(401);

    await apiTokenEntities.update(readOnly.id, {
      expiresAt: new Date('2020-01-01T00:00:00.000Z'),
    });
    await request(app.getHttpServer())
      .get('/api/v1/integrations/guests')
      .set('Authorization', `Bearer ${readOnly.token}`)
      .expect(401);
  });
});
