import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { RefreshSession } from '../auth/entities/refresh-session.entity';
import { EventRole } from '../common/domain.enums';
import { validCsrf } from '../auth/csrf-token';
import { EventAccessService } from '../events/event-access.service';
import { User } from '../users/entities/user.entity';

export const SEATING_NAMESPACE = '/seating';
export const seatingRoom = (eventId: string) => `event:${eventId}`;

interface SeatingClientData {
  userId?: string;
  sessionId?: string;
  expiresAt?: number;
  authReady?: Promise<boolean>;
  roles: Record<string, EventRole>;
  lastMoveAt: number;
}

interface JoinPayload {
  eventId?: unknown;
}

interface MovingPayload {
  eventId?: unknown;
  spaceId?: unknown;
  id?: unknown;
  x?: unknown;
  y?: unknown;
  rotation?: unknown;
  width?: unknown;
  height?: unknown;
}

export interface RemoteMove {
  eventId: string;
  spaceId: string;
  id: string;
  x: number;
  y: number;
  rotation: number;
  width: number;
  height: number;
  userId: string;
}

export interface PresenceUser {
  id: string;
  name: string;
  avatarUrl: string | null;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    try {
      out[part.slice(0, index).trim()] = decodeURIComponent(
        part.slice(index + 1).trim(),
      );
    } catch {
      // Ignora cookies malformadas sin tumbar la conexion.
    }
  }
  return out;
}

function finiteIn(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : null;
}

/**
 * Difusion en tiempo real del plano de mesas. El socket solo transporta
 * posiciones efimeras (`object:moving`), presencia y avisos de nueva version;
 * la escritura autoritativa sigue siendo el API REST con `version` optimista.
 */
@WebSocketGateway({ namespace: SEATING_NAMESPACE })
export class SeatingGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server?: Server;

  private readonly memberships = new Map<string, Set<string>>();
  private readonly clients = new Map<string, Map<string, Socket>>();
  private readonly presenceGeneration = new Map<string, number>();
  private presenceSequence = 0;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly access: EventAccessService,
    @InjectRepository(RefreshSession)
    private readonly sessions: Repository<RefreshSession>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  private allowedOrigins(): string[] {
    const main = this.config.get<string>('FRONTEND_ORIGIN', '');
    const extra = this.config.get<string>('FRONTEND_ORIGINS', '');
    return Array.from(
      new Set(
        `${extra},${main}`
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    );
  }

  private async authenticate(
    client: Socket,
  ): Promise<{ userId: string; sessionId: string; expiresAt: number }> {
    const origin = client.handshake.headers.origin;
    if (origin && !this.allowedOrigins().includes(origin))
      throw new Error('ORIGIN_NOT_ALLOWED');
    const cookies = parseCookies(client.handshake.headers.cookie);
    const token = cookies['__Host-tv_access'] ?? cookies.tv_access;
    if (!token) throw new Error('MISSING_TOKEN');
    const secret = this.config.getOrThrow<string>('JWT_ACCESS_SECRET');
    const payload = await this.jwt.verifyAsync<{
      sub: string;
      email: string;
      sid: string;
      exp: number;
    }>(token, { secret });
    const csrfToken = (client.handshake.auth as { csrfToken?: unknown })
      ?.csrfToken;
    if (
      !payload?.sub ||
      !payload?.sid ||
      typeof payload.exp !== 'number' ||
      !validCsrf(csrfToken, payload.sid, secret)
    )
      throw new Error('INVALID_HANDSHAKE');
    const session = await this.sessions.findOne({
      where: {
        id: payload.sid,
        userId: payload.sub,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
    });
    if (!session) throw new Error('INVALID_SESSION');
    return {
      userId: payload.sub,
      sessionId: payload.sid,
      expiresAt: payload.exp * 1000,
    };
  }

  async handleConnection(client: Socket) {
    const data = client.data as SeatingClientData;
    data.roles = {};
    data.lastMoveAt = 0;
    // Socket.IO can dispatch a join while the asynchronous handshake is still
    // validating the session. Make the join wait for that validation.
    data.authReady = this.authenticate(client)
      .then((identity) => {
        Object.assign(data, identity);
        return true;
      })
      .catch(() => {
        client.disconnect(true);
        return false;
      });
    await data.authReady;
  }

  handleDisconnect(client: Socket) {
    const events = this.memberships.get(client.id);
    this.memberships.delete(client.id);
    const data = client.data as SeatingClientData | undefined;
    for (const eventId of events ?? []) {
      this.clients.get(eventId)?.delete(client.id);
      if (this.clients.get(eventId)?.size === 0) this.clients.delete(eventId);
      if (data?.userId) void this.emitPresence(eventId).catch(() => undefined);
    }
  }

  private requireUser(client: Socket): string | null {
    return (client.data as SeatingClientData | undefined)?.userId ?? null;
  }

  private track(client: Socket, eventId: string) {
    const events = this.memberships.get(client.id) ?? new Set<string>();
    events.add(eventId);
    this.memberships.set(client.id, events);
    const clients = this.clients.get(eventId) ?? new Map<string, Socket>();
    clients.set(client.id, client);
    this.clients.set(eventId, clients);
  }

  private untrack(client: Socket, eventId: string) {
    this.memberships.get(client.id)?.delete(eventId);
    this.clients.get(eventId)?.delete(client.id);
    if (this.clients.get(eventId)?.size === 0) this.clients.delete(eventId);
    delete (client.data as SeatingClientData).roles[eventId];
  }

  private async currentRole(
    client: Socket,
    eventId: string,
  ): Promise<EventRole | null> {
    const data = client.data as SeatingClientData;
    if (
      !data.userId ||
      !data.sessionId ||
      !data.expiresAt ||
      data.expiresAt <= Date.now()
    ) {
      client.disconnect(true);
      return null;
    }
    const session = await this.sessions.findOne({
      where: {
        id: data.sessionId,
        userId: data.userId,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
    });
    if (!session) {
      client.disconnect(true);
      return null;
    }
    try {
      return await this.access.requireRole(
        eventId,
        data.userId,
        EventRole.VIEWER,
      );
    } catch {
      await client.leave(seatingRoom(eventId));
      const wasJoined = this.clients.get(eventId)?.has(client.id);
      this.untrack(client, eventId);
      client.emit('seating:access-revoked', { eventId });
      if (wasJoined) void this.emitPresence(eventId).catch(() => undefined);
      return null;
    }
  }

  private async authorizedClients(eventId: string): Promise<Socket[]> {
    const clients = [...(this.clients.get(eventId)?.values() ?? [])];
    const roles = await Promise.all(
      clients.map((client) => this.currentRole(client, eventId)),
    );
    return clients.filter(
      (client, i) => roles[i] && this.clients.get(eventId)?.has(client.id),
    );
  }

  async emitPresence(eventId: string) {
    const generation = ++this.presenceSequence;
    this.presenceGeneration.set(eventId, generation);
    const clients = await this.authorizedClients(eventId);
    // Database checks from overlapping joins/leaves may finish out of order.
    if (this.presenceGeneration.get(eventId) !== generation) return;
    const ids = [...new Set(clients.map((client) => this.requireUser(client)).filter(Boolean))] as string[];
    let users: PresenceUser[] = [];
    if (ids.length) {
      try {
        const rows = await this.users.find({
          where: ids.map((id) => ({ id })),
          select: { id: true, name: true, avatarUrl: true },
        });
        const byId = new Map(rows.map((row) => [row.id, row]));
        users = ids
          .map((id) => byId.get(id))
          .filter((row): row is User => !!row)
          .map((row) => ({ id: row.id, name: row.name, avatarUrl: row.avatarUrl ?? null }));
      } catch {
        users = [];
      }
    }
    for (const client of clients)
      client.emit('seating:presence', { eventId, editors: clients.length, users });
    if (!clients.length) this.presenceGeneration.delete(eventId);
  }

  async notifyVersion(eventId: string, version: number) {
    const clients = await this.authorizedClients(eventId);
    for (const client of clients)
      client.emit('seating:version', { eventId, version });
  }

  @SubscribeMessage('seating:join')
  async join(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: JoinPayload,
  ) {
    const data = client.data as SeatingClientData;
    if (data.authReady && !(await data.authReady)) return { ok: false };
    const userId = this.requireUser(client);
    const eventId = typeof body?.eventId === 'string' ? body.eventId : '';
    if (!userId || !eventId) return { ok: false };
    try {
      const role = await this.currentRole(client, eventId);
      if (!role) return { ok: false };
      (client.data as SeatingClientData).roles[eventId] = role;
      await client.join(seatingRoom(eventId));
      this.track(client, eventId);
      await this.emitPresence(eventId);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  @SubscribeMessage('seating:leave')
  async leave(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: JoinPayload,
  ) {
    const userId = this.requireUser(client);
    const eventId = typeof body?.eventId === 'string' ? body.eventId : '';
    if (!userId || !eventId) return { ok: false };
    await client.leave(seatingRoom(eventId));
    this.untrack(client, eventId);
    await this.emitPresence(eventId);
    return { ok: true };
  }

  @SubscribeMessage('object:moving')
  async moving(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: MovingPayload,
  ) {
    const data = client.data as SeatingClientData | undefined;
    const eventId = typeof body?.eventId === 'string' ? body.eventId : '';
    if (!data?.userId || !eventId) return;
    if (!this.clients.get(eventId)?.has(client.id)) return;
    const now = Date.now();
    if (now - data.lastMoveAt < 50) return;
    data.lastMoveAt = now;
    const move = sanitizeMove(body);
    if (!move) return;
    const role = await this.currentRole(client, eventId);
    if (role !== EventRole.EDITOR && role !== EventRole.OWNER) return;
    const targets = await this.authorizedClients(eventId);
    const stamped: RemoteMove = { ...move, userId: data.userId };
    for (const target of targets)
      if (target.id !== client.id) target.emit('object:moving', stamped);
  }
}

function sanitizeMove(body: MovingPayload): Omit<RemoteMove, 'userId'> | null {
  const eventId = typeof body.eventId === 'string' ? body.eventId : '';
  const spaceId = typeof body.spaceId === 'string' ? body.spaceId : '';
  const id = typeof body.id === 'string' ? body.id : '';
  const x = finiteIn(body.x, 0, 500);
  const y = finiteIn(body.y, 0, 500);
  const rotation = finiteIn(body.rotation, -360, 360);
  const width = finiteIn(body.width, 0.25, 500);
  const height = finiteIn(body.height, 0.25, 500);
  if (
    !eventId ||
    !spaceId ||
    !id ||
    x === null ||
    y === null ||
    rotation === null ||
    width === null ||
    height === null
  )
    return null;
  return { eventId, spaceId, id, x, y, rotation, width, height };
}
