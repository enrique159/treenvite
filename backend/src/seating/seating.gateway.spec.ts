import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { csrfForSession } from '../auth/csrf-token';
import { EventRole } from '../common/domain.enums';
import { EventAccessService } from '../events/event-access.service';
import { SeatingGateway, seatingRoom } from './seating.gateway';

const secret = 'secreto-de-prueba-suficientemente-largo';
const move = {
  eventId: 'evento-1',
  spaceId: 'espacio-1',
  id: 'mesa-1',
  x: 3,
  y: 4,
  rotation: 0,
  width: 1.8,
  height: 1.8,
};

function socket(id: string, userId = 'usuaria-1') {
  return {
    id,
    data: {
      userId,
      sessionId: `session-${id}`,
      expiresAt: Date.now() + 60_000,
      roles: {},
      lastMoveAt: 0,
    },
    handshake: {
      headers: { cookie: 'tv_access=token', origin: 'http://localhost:5173' },
      auth: { csrfToken: csrfForSession(`session-${id}`, secret) },
    },
    join: jest.fn().mockResolvedValue(undefined),
    leave: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn(),
    emit: jest.fn(),
  };
}

describe('SeatingGateway', () => {
  const build = () => {
    const jwt = { verifyAsync: jest.fn() };
    const config = {
      get: jest.fn((key: string, fallback = '') =>
        key === 'FRONTEND_ORIGIN' ? 'http://localhost:5173' : fallback,
      ),
      getOrThrow: jest.fn(() => secret),
    };
    const access = {
      requireRole: jest.fn().mockResolvedValue(EventRole.EDITOR),
    };
    const sessions = {
      findOne: jest.fn().mockResolvedValue({ id: 'session' }),
    };
    const users = {
      find: jest.fn().mockImplementation(({ where }: { where: { id: string }[] }) =>
        Promise.resolve(
          where.map(({ id }) => ({
            id,
            name: `Nombre ${id}`,
            avatarUrl: null,
          })),
        ),
      ),
    };
    const gateway = new SeatingGateway(
      jwt as unknown as JwtService,
      config as unknown as ConfigService,
      access as unknown as EventAccessService,
      sessions as never,
      users as never,
    );
    return { gateway, jwt, access, sessions, users };
  };

  it('autentica cookie, sesión y CSRF, y rechaza una conexión sin cookie', async () => {
    const { gateway, jwt } = build();
    const client = socket('1');
    jwt.verifyAsync.mockResolvedValue({
      sub: 'usuaria-1',
      sid: 'session-1',
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    await gateway.handleConnection(client as never);
    expect(client.disconnect).not.toHaveBeenCalled();
    client.handshake.headers.cookie = '';
    await gateway.handleConnection(client as never);
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('espera la autenticación cuando join llega antes de que termine el handshake', async () => {
    const { gateway, jwt } = build();
    const client = socket('1');
    client.data.userId = '';
    let verify!: (payload: object) => void;
    jwt.verifyAsync.mockReturnValue(
      new Promise((resolve) => {
        verify = resolve;
      }),
    );
    const connecting = gateway.handleConnection(client as never);
    const joining = gateway.join(client as never, { eventId: 'evento-1' });
    verify({
      sub: 'usuaria-1',
      sid: 'session-1',
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    await connecting;
    await expect(joining).resolves.toEqual({ ok: true });
    expect(client.join).toHaveBeenCalledWith('event:evento-1');
  });

  it('cuenta conexiones y conserva presencia al cerrar una de las dos del mismo usuario', async () => {
    const { gateway } = build();
    const first = socket('1');
    const second = socket('2');
    expect(seatingRoom('evento-1')).toBe('event:evento-1');
    expect(await gateway.join(first as never, { eventId: 'evento-1' })).toEqual(
      { ok: true },
    );
    await gateway.join(second as never, { eventId: 'evento-1' });
    expect(first.emit).toHaveBeenLastCalledWith('seating:presence', {
      eventId: 'evento-1',
      editors: 2,
      users: [{ id: 'usuaria-1', name: 'Nombre usuaria-1', avatarUrl: null }],
    });
    await gateway.leave(second as never, { eventId: 'evento-1' });
    expect(first.emit).toHaveBeenLastCalledWith('seating:presence', {
      eventId: 'evento-1',
      editors: 1,
      users: [{ id: 'usuaria-1', name: 'Nombre usuaria-1', avatarUrl: null }],
    });
  });

  it('difunde movimientos válidos solo a otras conexiones autorizadas y limita la frecuencia', async () => {
    const { gateway } = build();
    const first = socket('1');
    const second = socket('2', 'usuaria-2');
    await gateway.join(first as never, { eventId: 'evento-1' });
    await gateway.join(second as never, { eventId: 'evento-1' });
    first.emit.mockClear();
    second.emit.mockClear();
    await gateway.moving(first as never, move);
    await gateway.moving(first as never, { ...move, x: 4 });
    expect(second.emit).toHaveBeenCalledTimes(1);
    expect(second.emit).toHaveBeenCalledWith('object:moving', { ...move, userId: 'usuaria-1' });
    expect(first.emit).not.toHaveBeenCalled();
  });

  it('expulsa antes de difundir cuando se revoca el acceso y no acepta movimientos posteriores', async () => {
    const { gateway, access } = build();
    const owner = socket('1', 'owner');
    const revoked = socket('2', 'revoked');
    await gateway.join(owner as never, { eventId: 'evento-1' });
    await gateway.join(revoked as never, { eventId: 'evento-1' });
    access.requireRole.mockImplementation((_event, user: string) =>
      user === 'revoked'
        ? Promise.reject(new Error('revoked'))
        : Promise.resolve(EventRole.OWNER),
    );
    revoked.emit.mockClear();
    await gateway.notifyVersion('evento-1', 7);
    expect(revoked.leave).toHaveBeenCalledWith('event:evento-1');
    expect(revoked.emit).toHaveBeenCalledWith('seating:access-revoked', {
      eventId: 'evento-1',
    });
    expect(revoked.emit).not.toHaveBeenCalledWith(
      'seating:version',
      expect.anything(),
    );
    owner.emit.mockClear();
    await gateway.moving(revoked as never, move);
    expect(owner.emit).not.toHaveBeenCalledWith(
      'object:moving',
      expect.anything(),
    );
  });

  it('no difunde datos a sesiones revocadas y no permite mover a un viewer', async () => {
    const { gateway, access, sessions } = build();
    const editor = socket('1');
    const other = socket('2');
    await gateway.join(editor as never, { eventId: 'evento-1' });
    await gateway.join(other as never, { eventId: 'evento-1' });
    sessions.findOne.mockImplementation(
      ({ where }: { where: { id: string } }) =>
        Promise.resolve(where.id === 'session-2' ? null : { id: where.id }),
    );
    other.emit.mockClear();
    await gateway.notifyVersion('evento-1', 8);
    expect(other.disconnect).toHaveBeenCalledWith(true);
    expect(other.emit).not.toHaveBeenCalledWith(
      'seating:version',
      expect.anything(),
    );
    access.requireRole.mockResolvedValue(EventRole.VIEWER);
    editor.emit.mockClear();
    await gateway.moving(editor as never, move);
    expect(other.emit).not.toHaveBeenCalledWith(
      'object:moving',
      expect.anything(),
    );
  });
});
