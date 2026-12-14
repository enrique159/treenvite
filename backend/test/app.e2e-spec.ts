import './load-test-env';
import { SeatingService } from '../src/seating/seating.service';
import { ObjectDto } from '../src/seating/seating.dto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { getRepositoryToken } from '@nestjs/typeorm';
import cookieParser from 'cookie-parser';
import { randomBytes, randomUUID } from 'crypto';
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
import { RelationSuggestion } from '../src/guests/entities/relation-suggestion.entity';
import { GuestsService } from '../src/guests/guests.service';
import { IntegrationsModule } from '../src/integrations/integrations.module';
import { EventMember } from '../src/members/entities/event-member.entity';
import { User } from '../src/users/entities/user.entity';
import { RefreshSession } from '../src/auth/entities/refresh-session.entity';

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
    app.use(cookieParser());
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

  it('permite guardar desde dos pestañas con tokens CSRF de la misma sesión', async () => {
    const users = app.get<Repository<User>>(getRepositoryToken(User));
    const sessions = app.get<Repository<RefreshSession>>(
      getRepositoryToken(RefreshSession),
    );
    const eventRows = app.get<Repository<Event>>(getRepositoryToken(Event));
    const owner = await users.save({
      name: 'CSRF E2E',
      email: `csrf-${Date.now()}@example.com`,
    });
    const event = await app.get(EventsService).create(owner.id, {
      name: 'CSRF E2E',
      type: 'Cena',
      startsAt: '2027-04-12T18:00:00Z',
      location: 'Salón',
      organizadores: ['Equipo'],
    });
    try {
      const session = await sessions.save({
        userId: owner.id,
        tokenHash: randomBytes(32).toString('hex'),
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        csrfHash: null,
      });
      const token = await app
        .get(JwtService)
        .signAsync(
          { sub: owner.id, email: owner.email, sid: session.id },
          { secret: process.env.JWT_ACCESS_SECRET!, expiresIn: '1m' },
        );
      const cookie = `tv_access=${token}`;
      const first = await request(app.getHttpServer())
        .get('/api/v1/auth/csrf')
        .set('Cookie', cookie)
        .expect(200);
      const second = await request(app.getHttpServer())
        .get('/api/v1/auth/csrf')
        .set('Cookie', cookie)
        .expect(200);
      expect(first.headers['cache-control']).toContain('no-store');
      expect(first.body.csrfToken).toBe(second.body.csrfToken);
      const space = {
        name: 'Salón',
        width: 10,
        height: 10,
        showSeats: true,
        background: { x: 0, y: 0, scale: 1, opacity: 50, locked: true },
      };
      await request(app.getHttpServer())
        .post(`/api/v1/events/${event.id}/seating/spaces`)
        .set('Cookie', cookie)
        .set('X-CSRF-Token', first.body.csrfToken)
        .send({ ...space, version: 0 })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/events/${event.id}/seating/spaces`)
        .set('Cookie', cookie)
        .set('X-CSRF-Token', second.body.csrfToken)
        .send({ ...space, name: 'Patio', version: 1 })
        .expect(201);
      await sessions.update(session.id, { revokedAt: new Date() });
      await request(app.getHttpServer())
        .get('/api/v1/auth/csrf')
        .set('Cookie', cookie)
        .expect(401);
    } finally {
      await eventRows.delete(event.id);
      await users.delete(owner.id);
    }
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
      expect(guest.invitationSent).toBe(false);
      expect(
        (await guests.getForEvent(event.id, guest.id)).invitationSent,
      ).toBe(false);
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
      ).resolves.toEqual(position);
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
      expect(
        (await guests.tree(viewer.id, event.id)).find(
          ({ id }) => id === organizer.id,
        )?.treePosition,
      ).toEqual(position);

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
      await expect(
        guests.update(viewer.id, event.id, guest.id, { invitationSent: true }),
      ).rejects.toMatchObject({ status: 403 });
      const sent = await guests.update(owner.id, event.id, guest.id, {
        invitationSent: true,
      });
      expect(
        (await guests.getForEvent(event.id, guest.id)).invitationSent,
      ).toBe(true);
      await guests.update(owner.id, event.id, guest.id, {
        invitationSent: false,
        version: sent.version,
      });
      expect(
        (await guests.getForEvent(event.id, guest.id)).invitationSent,
      ).toBe(false);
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
        companionRsvps: [RsvpStatus.CONFIRMED, RsvpStatus.DECLINED],
      });
      await expect(
        guests.getForEvent(event.id, guest.id),
      ).resolves.toMatchObject({
        companions: 3,
        companionNames: ['', 'María López', 'Jorge Díaz'],
        companionRsvps: [
          RsvpStatus.CONFIRMED,
          RsvpStatus.DECLINED,
          RsvpStatus.PENDING,
        ],
      });
      await expect(
        guests.updateForEvent(event.id, guest.id, {
          notes: 'Llegan juntos',
          version: guest.version,
        }),
      ).resolves.toMatchObject({
        companionNames: ['', 'María López', 'Jorge Díaz'],
        companionRsvps: [
          RsvpStatus.CONFIRMED,
          RsvpStatus.DECLINED,
          RsvpStatus.PENDING,
        ],
      });
      await expect(
        guests.updateForEvent(event.id, guest.id, { companions: 2 }),
      ).resolves.toMatchObject({
        companions: 2,
        companionNames: ['', 'María López'],
        companionRsvps: [RsvpStatus.CONFIRMED, RsvpStatus.DECLINED],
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
        guests.updateForEvent(event.id, guest.id, {
          companions: 1,
          companionRsvps: [RsvpStatus.PENDING, RsvpStatus.CONFIRMED],
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'TOO_MANY_COMPANION_RSVPS' }),
      });
      await expect(
        guests.updateForEvent(event.id, guest.id, { companions: 0 }),
      ).resolves.toMatchObject({ companions: 0, companionNames: null });
    } finally {
      await eventRows.delete(event.id);
      await users.delete(owner.id);
    }
  });

  it('preserves organizer assignments and guest branches across event edits', async () => {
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
      expect((await events.get(owner.id, event.id)).organizerOptions).toEqual([
        { id: first.id, name: 'Patricia' },
        { id: second.id, name: 'Álex' },
      ]);
      const one = await guests.create(owner.id, event.id, {
        name: 'Invitada asociada',
        parentId: first.id,
        invitedByOrganizerId: second.id,
      });
      const two = await guests.create(owner.id, event.id, {
        name: 'Invitado asociado',
        parentId: second.id,
        invitedByOrganizerId: first.id,
      });
      const nested = await guests.create(owner.id, event.id, {
        name: 'Invitada descendiente',
        parentId: two.id,
      });
      expect(
        (await guests.listForEvent(event.id, new GuestListQueryDto())).total,
      ).toBe(3);
      expect(await guests.exportCsv(owner.id, event.id)).toContain(
        '"Patricia"',
      );
      const sorted = await guests.listForEvent(
        event.id,
        Object.assign(new GuestListQueryDto(), {
          sort: 'invitedByOrganizerId',
          direction: 'DESC',
          limit: 1,
        }),
      );
      expect(sorted.items.map(({ id }) => id)).toEqual([two.id]);
      await expect(
        guests.update(owner.id, event.id, nested.id, {
          invitedByOrganizerId: one.id,
        }),
      ).rejects.toThrow('Elige una persona organizadora de este evento');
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
          expect.objectContaining({
            id: one.id,
            parentId: first.id,
            invitedByOrganizerId: null,
          }),
          expect.objectContaining({
            id: two.id,
            parentId: null,
            invitedByOrganizerId: first.id,
          }),
          expect.objectContaining({ id: nested.id, parentId: two.id }),
        ]),
      );
      expect(await guests.exportCsv(owner.id, event.id)).toContain(
        '"Patricia Pérez"',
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
      expect(await guests.getForEvent(event.id, two.id)).toMatchObject({
        invitedByOrganizerId: null,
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

  it('keeps one reservation per group across spaces, token reads, and concurrent edits', async () => {
    const users = app.get<Repository<User>>(getRepositoryToken(User));
    const events = app.get(EventsService),
      guests = app.get(GuestsService),
      seating = app.get(SeatingService);
    const owner = await users.save({
      name: 'Prueba de mesas',
      email: `seating-${Date.now()}@example.com`,
    });
    const event = await events.create(owner.id, {
      name: 'Cena',
      type: 'Cena',
      startsAt: '2027-04-12T18:00:00Z',
      location: 'Salón',
      organizadores: ['Equipo'],
    });
    const other = await events.create(owner.id, {
      name: 'Otro',
      type: 'Cena',
      startsAt: '2027-04-12T18:00:00Z',
      location: 'Salón',
      organizadores: ['Equipo'],
    });
    const eventRows = app.get<Repository<Event>>(getRepositoryToken(Event));
    try {
      const tokens = app.get(ApiTokensService);
      const auth = await tokens.create(owner.id, event.id, {
        name: 'Mesas',
        permission: ApiTokenPermission.READ,
      });
      const get = (path: string) =>
        request(app.getHttpServer())
          .get('/api/v1/integrations/' + path)
          .set('Authorization', 'Bearer ' + auth.token);
      const who = owner.id,
        id = event.id;
      const empty = await seating.workspace(who, id);
      expect(empty.spaces).toHaveLength(0);
      const config = {
        name: 'Salón',
        width: 10,
        height: 12,
        showSeats: true,
        background: { x: 0, y: 0, scale: 1, locked: true, opacity: 55 },
      };
      const room = await seating.saveSpace(who, id, null, {
        ...config,
        version: 0,
      });
      const terrace = await seating.saveSpace(who, id, null, {
        ...config,
        name: 'Terraza',
        version: 1,
      });
      const spec: ObjectDto = {
        kind: 'table',
        shape: 'round',
        name: 'Mesa 1',
        x: 4,
        y: 4,
        width: 2,
        height: 2,
        rotation: 30,
        capacity: 3,
        version: 2,
      };
      const first = (await seating.saveObject(who, id, room.id!, null, spec))
        .id!;
      const second = (
        await seating.saveObject(who, id, terrace.id!, null, {
          ...spec,
          version: 3,
        })
      ).id!;
      const ana = await guests.create(who, id, { name: 'Ana', companions: 2 });
      const leo = await guests.create(who, id, { name: 'Leo', companions: 2 });
      const simultaneous = await Promise.allSettled(
        [ana, leo].map((g) =>
          seating.assign(who, id, g.id, {
            tableId: first,
            seat: 2,
            version: 4,
          }),
        ),
      );
      expect(simultaneous.filter((r) => r.status === 'fulfilled')).toHaveLength(
        1,
      );
      const winner = simultaneous[0].status === 'fulfilled' ? ana : leo,
        loser = winner === ana ? leo : ana;
      await expect(
        seating.assign(who, id, loser.id, {
          tableId: first,
          seat: null,
          version: 5,
        }),
      ).rejects.toMatchObject({ status: 409 });
      await get('tables?spaceId=' + room.id)
        .expect(200)
        .expect(({ body }) =>
          expect(body).toMatchObject({
            total: 1,
            items: [{ id: first, occupied: 3, available: 0 }],
          }),
        );
      await get('guests/' + winner.id)
        .expect(200)
        .expect(({ body }) =>
          expect(body.seating).toMatchObject({
            tableId: first,
            spaceId: room.id,
            seat: 2,
          }),
        );
      await expect(seating.table(other.id, first)).rejects.toMatchObject({
        status: 404,
      });
      await expect(seating.workspace(loser.id, id)).rejects.toMatchObject({
        status: 403,
      });
      await seating.assign(who, id, winner.id, {
        tableId: second,
        seat: null,
        version: 5,
      });
      expect(await seating.table(id, first)).toMatchObject({ occupied: 0 });
      const writable = await tokens.create(who, id, {
        name: 'Confirmaciones',
        permission: ApiTokenPermission.READ_WRITE,
      });
      const patchWinner = (changes: object) =>
        request(app.getHttpServer())
          .patch('/api/v1/integrations/guests/' + winner.id)
          .set('Authorization', 'Bearer ' + writable.token)
          .send(changes);
      await patchWinner({ companions: 3, version: winner.version }).expect(200);
      await get('tables/' + second)
        .expect(200)
        .expect(({ body }) =>
          expect(body).toMatchObject({
            occupied: 4,
            overflow: 1,
            assignments: [{ guestId: winner.id, places: 4, seat: null }],
          }),
        );
      await expect(
        seating.saveObject(who, id, terrace.id!, second, {
          ...spec,
          capacity: 2,
          version: 7,
        }),
      ).rejects.toMatchObject({ status: 409 });
      await patchWinner({
        rsvp: RsvpStatus.DECLINED,
        version: winner.version + 1,
      })
        .expect(200)
        .expect(({ body }) => expect(body.seating).toBeNull());
      expect(await seating.table(id, second)).toMatchObject({
        occupied: 0,
        assignments: [],
      });
      await seating.assign(who, id, loser.id, {
        tableId: first,
        seat: 1,
        version: 8,
      });
      await seating.deleteSpace(who, id, room.id!, 9);
      await get('guests/' + loser.id)
        .expect(200)
        .expect(({ body }) => expect(body.seating).toBeNull());
      await guests.update(who, id, loser.id, { companions: 0 });
      await seating.assign(who, id, loser.id, {
        tableId: second,
        seat: 3,
        version: 10,
      });
      const third = await guests.create(who, id, { name: 'Otro titular' });
      await expect(
        seating.assign(who, id, third.id, {
          tableId: second,
          seat: 3,
          version: 11,
        }),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        seating.saveObject(who, id, terrace.id!, second, {
          ...spec,
          capacity: 2,
          version: 11,
        }),
      ).rejects.toMatchObject({ status: 409 });
      const otherToken = await tokens.create(who, other.id, {
        name: 'Integración de otro evento',
        permission: ApiTokenPermission.READ_WRITE,
      });
      const removeLoser = (token: string) =>
        request(app.getHttpServer())
          .delete('/api/v1/integrations/guests/' + loser.id)
          .set('Authorization', 'Bearer ' + token);
      await removeLoser(otherToken.token)
        .expect(404)
        .expect(({ body }) => expect(body.code).toBe('GUEST_NOT_FOUND'));
      await removeLoser(writable.token).expect(204, '');
      expect(await seating.workspace(who, id)).toMatchObject({
        assignments: [],
        version: 12,
      });
    } finally {
      await eventRows.delete([event.id, other.id]);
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
        '/api/v1/integrations/events/{eventId}/guests',
        '/api/v1/integrations/events/{eventId}/guests/batch',
        '/api/v1/integrations/tables',
        '/api/v1/integrations/tables/{tableId}',
      ]),
    );
    for (const suffix of ['', '/batch']) {
      const post =
        document.paths[`/api/v1/integrations/events/{eventId}/guests${suffix}`]
          .post;
      expect(post?.responses).toHaveProperty('201');
      expect(post?.parameters).toContainEqual(
        expect.objectContaining({
          in: 'path',
          name: 'eventId',
          required: true,
        }),
      );
    }
    const deleteGuest =
      document.paths['/api/v1/integrations/guests/{guestId}'].delete;
    expect(deleteGuest?.responses).toHaveProperty('204');
    expect(deleteGuest?.parameters).toContainEqual(
      expect.objectContaining({
        in: 'path',
        name: 'guestId',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      }),
    );
    expect(paths.some((path) => path.includes('/auth/'))).toBe(false);
    expect(document.components?.securitySchemes).toHaveProperty('api-token');
  });

  it('lists, reads, creates, updates and deletes guests with event-scoped API tokens', async () => {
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

    const guestsPath = `/api/v1/integrations/events/${event.id}/guests`;
    const post = (path = guestsPath, token = writable.token) =>
      request(app.getHttpServer())
        .post(path)
        .set('Authorization', `Bearer ${token}`);
    const guestInput = {
      name: '  Nueva invitada  ',
      email: '  NUEVA@EXAMPLE.COM  ',
    };
    for (const [suffix, data] of [
      ['', guestInput],
      ['/batch', { guests: [guestInput] }],
    ] as const) {
      await request(app.getHttpServer())
        .post(guestsPath + suffix)
        .send(data)
        .expect(401);
      await post(guestsPath + suffix, readOnly.token)
        .send(data)
        .expect(403);
      await post(guestsPath.replace(event.id, randomUUID()) + suffix)
        .send(data)
        .expect(404)
        .expect(({ body }) => expect(body.code).toBe('EVENT_NOT_FOUND'));
    }
    await post(guestsPath.replace(event.id, 'invalid'))
      .send(guestInput)
      .expect(400);
    await post().send([guestInput]).expect(400);
    await post().send({ name: '  ' }).expect(400);

    const created = await post().send(guestInput).expect(201);
    expect(created.body).toMatchObject({
      eventId: event.id,
      name: 'Nueva invitada',
      email: 'nueva@example.com',
      companions: 0,
      rsvp: RsvpStatus.PENDING,
      seating: null,
      version: 1,
    });
    const batchPath = `${guestsPath}/batch`;
    const batch = await post(batchPath)
      .send({
        guests: [{ name: 'Jorge', parentId: created.body.id }, { name: 'Ana' }],
      })
      .expect(201);
    expect(batch.body.items).toMatchObject([
      {
        eventId: event.id,
        name: 'Jorge',
        parentId: created.body.id,
        version: 1,
      },
      { eventId: event.id, name: 'Ana', parentId: null, version: 1 },
    ]);
    for (const invalid of [
      [],
      [null],
      [[guestInput]],
      [{ rsvp: RsvpStatus.PENDING }],
      Array(101).fill(guestInput),
    ]) {
      await post(batchPath).send({ guests: invalid }).expect(400);
    }
    await post(batchPath)
      .send({
        guests: [
          {
            name: 'No debe persistir',
            relationLabel: 'Relación exclusiva del lote',
          },
          { name: 'Padre inválido', parentId: randomUUID() },
        ],
      })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('PARENT_NOT_IN_EVENT'));
    expect(await guests.countBy({ eventId: event.id })).toBe(4);
    const suggestions = app.get<Repository<RelationSuggestion>>(
      getRepositoryToken(RelationSuggestion),
    );
    expect(
      await suggestions.countBy({
        eventId: event.id,
        label: 'Relación exclusiva del lote',
      }),
    ).toBe(0);

    const parentPath = `/api/v1/integrations/guests/${created.body.id}`;
    const child = batch.body.items[0];
    const remove = (path = parentPath, token = writable.token) =>
      request(app.getHttpServer())
        .delete(path)
        .set('Authorization', `Bearer ${token}`);
    await request(app.getHttpServer()).delete(parentPath).expect(401);
    await remove(parentPath, readOnly.token)
      .expect(403)
      .expect(({ body }) =>
        expect(body.code).toBe('API_TOKEN_INSUFFICIENT_PERMISSION'),
      );
    await remove('/api/v1/integrations/guests/invalid')
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('VALIDATION_ERROR'));
    await remove()
      .expect(409)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          code: 'GUEST_HAS_CHILDREN',
          details: { children: [{ id: child.id, name: 'Jorge' }] },
        }),
      );
    await request(app.getHttpServer())
      .patch(`/api/v1/integrations/guests/${child.id}`)
      .set('Authorization', `Bearer ${writable.token}`)
      .send({ parentId: null, version: child.version })
      .expect(200);
    await remove().expect(204, '');
    await remove()
      .expect(404)
      .expect(({ body }) => expect(body.code).toBe('GUEST_NOT_FOUND'));
    expect(await guests.findOneByOrFail({ id: child.id })).toMatchObject({
      parentId: null,
    });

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
