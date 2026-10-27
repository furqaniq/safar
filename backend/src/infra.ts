import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import Redis from 'ioredis';
import { Server, Socket } from 'socket.io';
import type { JwtUser } from './auth';
import { Role } from './entities';

const ONLINE_KEY = 'drivers:online';

/** Live driver positions, kept in a Redis GEO set for fast nearest-driver search. */
@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', { maxRetriesPerRequest: 3 });

  setDriverLocation(driverId: string, lat: number, lng: number) {
    return this.client.geoadd(ONLINE_KEY, lng, lat, driverId);
  }

  removeDriver(driverId: string) {
    return this.client.zrem(ONLINE_KEY, driverId);
  }

  /** Driver ids within radiusKm of the point, nearest first. */
  async nearbyDrivers(lat: number, lng: number, radiusKm: number): Promise<{ id: string; km: number }[]> {
    const rows = (await this.client.geosearch(
      ONLINE_KEY, 'FROMLONLAT', lng, lat, 'BYRADIUS', radiusKm, 'km', 'ASC', 'COUNT', 25, 'WITHDIST',
    )) as [string, string][];
    return rows.map(([id, km]) => ({ id, km: Number(km) }));
  }

  async setJson(key: string, value: unknown, ttlSeconds: number) {
    await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.client.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  }

  onModuleDestroy() {
    this.client.disconnect();
  }
}

/** Socket.IO push channel. Each user joins `user:<id>`; admins also join `admins`. */
@WebSocketGateway({ cors: { origin: true, credentials: true } })
export class RealtimeGateway implements OnGatewayConnection {
  private log = new Logger('Realtime');
  @WebSocketServer() server?: Server;

  constructor(private jwt: JwtService) {}

  handleConnection(client: Socket) {
    try {
      const user = this.jwt.verify<JwtUser>(client.handshake.auth?.token);
      client.join(`user:${user.sub}`);
      if (user.role === Role.ADMIN) client.join('admins');
    } catch {
      this.log.debug('Rejected socket without a valid token');
      client.disconnect(true);
    }
  }

  toUser(userId: string | null | undefined, event: string, data: unknown) {
    if (userId) this.server?.to(`user:${userId}`).emit(event, data);
  }

  toAdmins(event: string, data: unknown) {
    this.server?.to('admins').emit(event, data);
  }
}
