import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Post,
} from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { randomBytes } from 'crypto';
import { In, Repository } from 'typeorm';
import { Auth, CurrentUser, JwtUser } from './auth';
import { LocationDto } from './dto';
import { Driver, DriverStatus, PaymentMethod, Ride, RideStatus, Role, User, VehicleType } from './entities';
import { PricingService } from './pricing-wallet';
import { ACTIVE, RidesService } from './rides';

/**
 * Test mode: simulated drivers and a simulated passenger that play the other side of a ride,
 * so one person can test the passenger or driver flow alone.
 */

const STEP_M = Number(process.env.SIM_STEP_M ?? 250); // distance a test driver moves per tick
const TICK_MS = 1500;
const ACCEPT_AFTER_MS = 2500;
const WAIT_AT_PICKUP_MS = 4000;

const BOTS = [
  { email: 'sim-bilal@demo.com', name: 'Bilal (test driver)', gender: 'male', vehicleType: VehicleType.CAR, vehicleMake: 'Honda', vehicleModel: 'Civic', vehicleColor: 'Grey', plate: 'TST-101' },
  { email: 'sim-hina@demo.com', name: 'Hina (test driver)', gender: 'female', vehicleType: VehicleType.CAR, vehicleMake: 'Toyota', vehicleModel: 'Yaris', vehicleColor: 'Blue', plate: 'TST-102' },
  { email: 'sim-kamran@demo.com', name: 'Kamran (test driver)', gender: 'male', vehicleType: VehicleType.MINI, vehicleMake: 'Suzuki', vehicleModel: 'Alto', vehicleColor: 'White', plate: 'TST-103' },
  { email: 'sim-zain@demo.com', name: 'Zain (test rider)', gender: 'male', vehicleType: VehicleType.BIKE, vehicleMake: 'Honda', vehicleModel: 'CG 125', vehicleColor: 'Black', plate: 'TST-104' },
];
const PASSENGER = { email: 'sim-passenger@demo.com', name: 'Sana (test passenger)', gender: 'female' };

const PLACES = [
  { name: 'Liberty Market, Gulberg', lat: 31.5104, lng: 74.3416 },
  { name: 'Emporium Mall, Johar Town', lat: 31.4673, lng: 74.2659 },
  { name: 'Gaddafi Stadium', lat: 31.5131, lng: 74.3335 },
  { name: 'Packages Mall', lat: 31.4713, lng: 74.3562 },
  { name: 'Badshahi Mosque', lat: 31.5879, lng: 74.3096 },
  { name: 'LUMS, DHA', lat: 31.4704, lng: 74.4097 },
  { name: 'Allama Iqbal Airport', lat: 31.5216, lng: 74.4036 },
  { name: 'Mall of Lahore, Cantt', lat: 31.5233, lng: 74.3817 },
];

type Pt = { lat: number; lng: number };

function distanceM(a: Pt, b: Pt) {
  const dLat = (b.lat - a.lat) * 111320;
  const dLng = (b.lng - a.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}

function offset(p: Pt, metres: number, bearingDeg: number): Pt {
  const rad = (bearingDeg * Math.PI) / 180;
  return {
    lat: p.lat + (metres * Math.cos(rad)) / 111320,
    lng: p.lng + (metres * Math.sin(rad)) / (111320 * Math.cos((p.lat * Math.PI) / 180)),
  };
}

/** Move STEP_M metres along the path, dropping the points that have been passed. */
function stepAlong(from: Pt, path: Pt[]): Pt {
  let here = from;
  let left = STEP_M;
  while (path.length) {
    const d = distanceM(here, path[0]);
    if (d > left) {
      const f = left / d;
      return { lat: here.lat + (path[0].lat - here.lat) * f, lng: here.lng + (path[0].lng - here.lng) * f };
    }
    here = path.shift()!;
    left -= d;
  }
  return here;
}

export class SimDriversDto extends LocationDto {
  @ApiProperty() @IsBoolean() enabled: boolean;
}

export class SimRideDto extends LocationDto {
  @ApiPropertyOptional({ enum: VehicleType }) @IsOptional() @IsEnum(VehicleType) vehicleType?: VehicleType;
}

@Injectable()
export class SimService implements OnApplicationBootstrap, OnModuleDestroy {
  private log = new Logger('Simulator');
  private timer?: NodeJS.Timeout;
  private running = false;
  private botIds: string[] = [];
  private passengerId = '';
  private offerSeenAt = new Map<string, number>();
  private arrivedAt = new Map<string, number>();
  /** Road path each test driver is following, keyed by driver; `leg` is the ride and stage it was planned for. */
  private paths = new Map<string, { leg: string; points: Pt[] }>();

  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Driver) private drivers: Repository<Driver>,
    @InjectRepository(Ride) private rides: Repository<Ride>,
    private ridesService: RidesService,
    private pricing: PricingService,
  ) {}

  get enabled() {
    return process.env.SIM_ENABLED !== 'false';
  }

  async onApplicationBootstrap() {
    if (process.env.SEED_ONLY || !this.enabled) return;
    await this.ensureAccounts();
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async status() {
    const bots = await this.drivers.findBy({ userId: In(this.botIds) });
    const online = bots.filter((b) => b.isOnline);
    return {
      available: this.enabled,
      driversOn: online.length > 0,
      drivers: online.map((b) => ({ id: b.userId, name: b.user.name, vehicleType: b.vehicleType, lat: b.lat, lng: b.lng })),
    };
  }

  /** Put the test drivers online in a ring around the point, or take them offline. */
  async setDrivers(enabled: boolean, at: Pt) {
    for (const [i, id] of this.botIds.entries()) {
      const pos = enabled ? offset(at, 400 + i * 200, i * 90 + 30) : null;
      const current = await this.drivers.findOneByOrFail({ userId: id });
      await this.ridesService.setOnline(id, {
        online: enabled,
        lat: pos?.lat ?? current.lat ?? at.lat,
        lng: pos?.lng ?? current.lng ?? at.lng,
      });
    }
    return this.status();
  }

  /** The test passenger requests a ride starting about 800 m from the point. */
  async requestRide(at: Pt, vehicleType: VehicleType, preferredDriverId?: string) {
    const existing = await this.rides.findOneBy({ passengerId: this.passengerId, status: In(ACTIVE) });
    if (existing?.status === RideStatus.REQUESTED) {
      await this.ridesService.cancel({ sub: this.passengerId, role: Role.PASSENGER, name: PASSENGER.name }, existing.id, 'Replaced by a new test ride');
    } else if (existing) {
      throw new BadRequestException('A test ride is already in progress. Finish it before requesting another.');
    }
    const pickup = offset(at, 800, Math.random() * 360);
    const candidates = PLACES.filter((p) => {
      const d = distanceM(pickup, p);
      return d > 2000 && d < 9000;
    });
    const drop = candidates.length
      ? candidates[Math.floor(Math.random() * candidates.length)]
      : { ...offset(pickup, 3500, Math.random() * 360), name: 'Test drop-off point' };
    const route = { pickupLat: pickup.lat, pickupLng: pickup.lng, dropoffLat: drop.lat, dropoffLng: drop.lng };
    const est = await this.ridesService.estimate(route);
    return this.ridesService.create(
      this.passengerId,
      {
        ...route,
        pickupAddress: 'Test pickup near you',
        dropoffAddress: drop.name,
        vehicleType,
        paymentMethod: PaymentMethod.CASH,
        quoteId: est.quoteId,
      },
      preferredDriverId,
    );
  }

  /** Both sides simulated: useful for watching a full ride on the admin live map. */
  async fullRide(at: Pt) {
    await this.setDrivers(true, at);
    return this.requestRide(at, VehicleType.CAR, this.botIds[0]);
  }

  private async ensureAccounts() {
    const hash = await bcrypt.hash(randomBytes(16).toString('hex'), 10);
    const ensureUser = async (spec: { email: string; name: string; gender: string }, role: Role) => {
      const found = await this.users.findOneBy({ email: spec.email });
      return found ?? this.users.save(this.users.create({ ...spec, role, passwordHash: hash, walletBalance: 0 }));
    };
    this.botIds = [];
    for (const { email, name, gender, ...vehicle } of BOTS) {
      const user = await ensureUser({ email, name, gender }, Role.DRIVER);
      if (!(await this.drivers.existsBy({ userId: user.id })))
        await this.drivers.save(this.drivers.create({ userId: user.id, status: DriverStatus.APPROVED, ...vehicle }));
      this.botIds.push(user.id);
    }
    this.passengerId = (await ensureUser(PASSENGER, Role.PASSENGER)).id;
  }

  /** One step of every test driver and the test passenger. */
  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      for (const id of this.botIds) await this.stepDriver(id);
      const p = await this.ridesService.active({ sub: this.passengerId, role: Role.PASSENGER, name: PASSENGER.name });
      if (p.pendingRating) await this.ridesService.rate({ sub: this.passengerId, role: Role.PASSENGER, name: PASSENGER.name }, p.pendingRating.id, { stars: 5 });
    } catch (e) {
      this.log.warn(`Simulator step failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private async stepDriver(id: string) {
    const me: JwtUser = { sub: id, role: Role.DRIVER, name: 'Test driver' };
    const { ride, offer, pendingRating } = await this.ridesService.active(me);
    const now = Date.now();

    if (offer && !ride) {
      const seen = this.offerSeenAt.get(offer.id) ?? now;
      this.offerSeenAt.set(offer.id, seen);
      if (now - seen >= ACCEPT_AFTER_MS) {
        this.offerSeenAt.delete(offer.id);
        await this.ridesService.accept(id, offer.id).catch(() => undefined);
      }
      return;
    }
    if (pendingRating && !ride) await this.ridesService.rate(me, pendingRating.id, { stars: 5 }).catch(() => undefined);
    if (!ride) return;

    const d = await this.drivers.findOneByOrFail({ userId: id });
    const here = { lat: d.lat ?? ride.pickupLat, lng: d.lng ?? ride.pickupLng };
    if (ride.status === RideStatus.ACCEPTED) {
      const pickup = { lat: ride.pickupLat, lng: ride.pickupLng };
      if (distanceM(here, pickup) < 30) await this.ridesService.arrive(id, ride.id);
      else await this.ridesService.updateLocation(id, await this.drive(id, `${ride.id}:pickup`, here, pickup));
    } else if (ride.status === RideStatus.DRIVER_ARRIVED) {
      const since = this.arrivedAt.get(ride.id) ?? now;
      this.arrivedAt.set(ride.id, since);
      if (now - since >= WAIT_AT_PICKUP_MS) {
        this.arrivedAt.delete(ride.id);
        await this.ridesService.start(id, ride.id);
      }
    } else if (ride.status === RideStatus.IN_PROGRESS) {
      const drop = { lat: ride.dropoffLat, lng: ride.dropoffLng };
      if (distanceM(here, drop) < 30) await this.ridesService.complete(id, ride.id);
      else await this.ridesService.updateLocation(id, await this.drive(id, `${ride.id}:dropoff`, here, drop));
    }
  }

  /** Next position on the road route to the target; the route is fetched once per leg. */
  private async drive(id: string, leg: string, here: Pt, target: Pt) {
    let path = this.paths.get(id);
    if (path?.leg !== leg) {
      const route = await this.pricing.route({ pickupLat: here.lat, pickupLng: here.lng, dropoffLat: target.lat, dropoffLng: target.lng });
      const points = (route.geometry ?? []).map(([lat, lng]) => ({ lat, lng }));
      path = { leg, points: [...points, target] };
      this.paths.set(id, path);
    }
    return stepAlong(here, path.points);
  }
}

@ApiTags('test mode')
@Controller('sim')
export class SimController {
  constructor(private sim: SimService, @InjectRepository(Driver) private drivers: Repository<Driver>) {}

  private check() {
    if (!this.sim.enabled) throw new ForbiddenException('Test mode is turned off on this server');
  }

  @Get('status') @Auth() status() {
    return this.sim.status();
  }

  /** Passenger view: test drivers appear near the point and handle your ride automatically. */
  @Post('drivers') @Auth() drivers_(@Body() dto: SimDriversDto) {
    this.check();
    return this.sim.setDrivers(dto.enabled, dto);
  }

  /** Driver view: a test passenger requests a ride near you, offered to you first. */
  @Post('ride') @Auth(Role.DRIVER, Role.ADMIN) async ride(@CurrentUser() u: JwtUser, @Body() dto: SimRideDto) {
    this.check();
    if (u.role === Role.DRIVER) {
      const me = await this.drivers.findOneByOrFail({ userId: u.sub });
      if (!me.isOnline) throw new BadRequestException('Go online first, then request a test ride');
      return this.sim.requestRide(dto, me.vehicleType, u.sub);
    }
    return this.sim.requestRide(dto, dto.vehicleType ?? VehicleType.CAR);
  }

  /** Admin view: both sides simulated. */
  @Post('full') @Auth(Role.ADMIN) full(@Body() dto: LocationDto) {
    this.check();
    return this.sim.fullRide(dto);
  }
}
