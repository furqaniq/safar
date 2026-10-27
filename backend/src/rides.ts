import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { In, MoreThan, Not, Repository } from 'typeorm';
import { Auth, CurrentUser, JwtUser } from './auth';
import { CancelDto, CreateRideDto, LocationDto, OnlineDto, RateDto, RouteDto, SosDto } from './dto';
import {
  Driver,
  DriverStatus,
  PaymentMethod,
  Rating,
  Ride,
  RideStatus,
  Role,
  SosEvent,
  toPoint,
  User,
} from './entities';
import { RealtimeGateway, RedisService } from './infra';
import { Estimate, PricingService, WalletService } from './pricing-wallet';

const OFFER_TIMEOUT_MS = Number(process.env.OFFER_TIMEOUT_MS ?? 15000);
const NO_DRIVER_TIMEOUT_MS = Number(process.env.NO_DRIVER_TIMEOUT_MS ?? 90000);
const RETRY_MS = 5000;
const SEARCH_RADII_KM = [3, 5, 8];
const QUOTE_TTL_S = 15 * 60;

type Quote = Estimate & RouteDto;
const sameRoute = (a: RouteDto, b: RouteDto) =>
  (['pickupLat', 'pickupLng', 'dropoffLat', 'dropoffLng'] as const).every((k) => Math.abs(a[k] - b[k]) < 1e-6);

export const ACTIVE = [RideStatus.REQUESTED, RideStatus.ACCEPTED, RideStatus.DRIVER_ARRIVED, RideStatus.IN_PROGRESS];
const ASSIGNED = [RideStatus.ACCEPTED, RideStatus.DRIVER_ARRIVED, RideStatus.IN_PROGRESS];
const CANCELLABLE = [RideStatus.REQUESTED, RideStatus.ACCEPTED, RideStatus.DRIVER_ARRIVED];

@Injectable()
export class RidesService implements OnApplicationBootstrap {
  private log = new Logger('Rides');
  private timers = new Map<string, NodeJS.Timeout>();
  /** Test rides can ask to be offered to a specific driver first. */
  private preferred = new Map<string, string>();

  constructor(
    @InjectRepository(Ride) private rides: Repository<Ride>,
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Driver) private drivers: Repository<Driver>,
    @InjectRepository(Rating) private ratings: Repository<Rating>,
    @InjectRepository(SosEvent) private sos: Repository<SosEvent>,
    private pricing: PricingService,
    private wallet: WalletService,
    private redis: RedisService,
    private rt: RealtimeGateway,
  ) {}

  /** After a restart: rebuild the Redis driver index and resume dispatching open requests. */
  async onApplicationBootstrap() {
    if (process.env.SEED_ONLY) return;
    const online = await this.drivers.findBy({ isOnline: true });
    for (const d of online) if (d.lat != null && d.lng != null) await this.redis.setDriverLocation(d.userId, d.lat, d.lng);
    const open = await this.rides.findBy({ status: RideStatus.REQUESTED });
    for (const r of open) await this.rides.update(r.id, { offeredDriverId: null }).then(() => this.dispatch(r.id));
  }

  // ---------- Passenger ----------

  /** Prices are locked for 15 minutes via quoteId, so the fare shown is the fare charged. */
  async estimate(dto: RouteDto) {
    const est = await this.pricing.estimate(dto);
    const quoteId = randomBytes(12).toString('hex');
    await this.redis.setJson(`quote:${quoteId}`, { ...est, ...dto } satisfies Quote, QUOTE_TTL_S);
    return { ...est, quoteId };
  }

  async create(passengerId: string, dto: CreateRideDto, preferredDriverId?: string) {
    if (await this.rides.existsBy({ passengerId, status: In(ACTIVE) }))
      throw new BadRequestException('You already have an active ride');
    const quote = dto.quoteId ? await this.redis.getJson<Quote>(`quote:${dto.quoteId}`) : null;
    const est = quote && sameRoute(quote, dto) ? quote : await this.pricing.estimate(dto);
    const estFare = est.fares[dto.vehicleType];
    const offeredFare = Math.round(dto.offeredFare ?? estFare);
    if (offeredFare < Math.floor(estFare * 0.8) || offeredFare > Math.ceil(estFare * 1.2))
      throw new BadRequestException(`Your offer must be between PKR ${Math.floor(estFare * 0.8)} and ${Math.ceil(estFare * 1.2)}`);
    if (dto.paymentMethod === PaymentMethod.WALLET && (await this.wallet.balance(passengerId)) < offeredFare)
      throw new BadRequestException('Not enough wallet balance for this ride. Top up or pay with cash.');

    const ride = await this.rides.save(
      this.rides.create({
        passengerId,
        vehicleType: dto.vehicleType,
        pickupLat: dto.pickupLat,
        pickupLng: dto.pickupLng,
        pickupAddress: dto.pickupAddress,
        pickup: toPoint(dto.pickupLat, dto.pickupLng),
        dropoffLat: dto.dropoffLat,
        dropoffLng: dto.dropoffLng,
        dropoffAddress: dto.dropoffAddress,
        dropoff: toPoint(dto.dropoffLat, dto.dropoffLng),
        distanceM: est.distanceM,
        durationS: est.durationS,
        estFare,
        offeredFare,
        paymentMethod: dto.paymentMethod,
        womenOnly: !!dto.womenOnly,
        shareToken: randomBytes(12).toString('hex'),
      }),
    );
    if (preferredDriverId) this.preferred.set(ride.id, preferredDriverId);
    void this.dispatch(ride.id);
    return this.view(ride.id);
  }

  async active(user: JwtUser) {
    const since = new Date(Date.now() - 60 * 60 * 1000);
    if (user.role === Role.DRIVER) {
      const ride = await this.rides.findOne({ where: { driverId: user.sub, status: In(ASSIGNED) } });
      const offer = await this.rides.findOne({ where: { offeredDriverId: user.sub, status: RideStatus.REQUESTED } });
      const unrated = await this.rides.findOne({
        where: { driverId: user.sub, status: RideStatus.COMPLETED, driverRated: false, completedAt: MoreThan(since) },
        order: { completedAt: 'DESC' },
      });
      return {
        ride: ride && (await this.view(ride.id)),
        offer: offer && { ...(await this.view(offer.id)), offerExpiresAt: this.offerExpiry(offer) },
        pendingRating: unrated && (await this.view(unrated.id)),
      };
    }
    const ride = await this.rides.findOne({ where: { passengerId: user.sub, status: In(ACTIVE) } });
    const unrated = await this.rides.findOne({
      where: { passengerId: user.sub, status: RideStatus.COMPLETED, passengerRated: false, completedAt: MoreThan(since) },
      order: { completedAt: 'DESC' },
    });
    return {
      ride: ride && (await this.view(ride.id)),
      offer: null,
      pendingRating: unrated && (await this.view(unrated.id)),
    };
  }

  async history(user: JwtUser) {
    const where = user.role === Role.DRIVER ? { driverId: user.sub } : { passengerId: user.sub };
    const rides = await this.rides.find({ where, order: { requestedAt: 'DESC' }, take: 50 });
    return rides.map((r) => this.strip(r));
  }

  async get(user: JwtUser, id: string) {
    const ride = await this.rides.findOneBy({ id });
    if (!ride) throw new NotFoundException('Ride not found');
    const involved = [ride.passengerId, ride.driverId, ride.offeredDriverId].includes(user.sub);
    if (!involved && user.role !== Role.ADMIN) throw new ForbiddenException();
    return this.view(id);
  }

  async cancel(user: JwtUser, id: string, reason?: string) {
    const ride = await this.rides.findOneBy({ id });
    if (!ride) throw new NotFoundException('Ride not found');
    const isPassenger = ride.passengerId === user.sub;
    if (!isPassenger && ride.driverId !== user.sub) throw new ForbiddenException();
    const res = await this.rides.update(
      { id, status: In(CANCELLABLE) },
      {
        status: RideStatus.CANCELLED,
        cancelledBy: isPassenger ? 'PASSENGER' : 'DRIVER',
        cancelReason: reason ?? null,
        cancelledAt: new Date(),
        offeredDriverId: null,
      },
    );
    if (!res.affected) throw new BadRequestException('This ride can no longer be cancelled');
    this.clearTimer(id);
    if (ride.offeredDriverId) this.rt.toUser(ride.offeredDriverId, 'ride:offer-expired', { rideId: id });
    return this.broadcast(id);
  }

  async rate(user: JwtUser, id: string, dto: RateDto) {
    const ride = await this.rides.findOneBy({ id });
    if (!ride || ride.status !== RideStatus.COMPLETED) throw new BadRequestException('Only completed rides can be rated');
    const isPassenger = ride.passengerId === user.sub;
    if (!isPassenger && ride.driverId !== user.sub) throw new ForbiddenException();
    const flag = isPassenger ? 'passengerRated' : 'driverRated';
    const res = await this.rides.update({ id, [flag]: false }, { [flag]: true });
    if (!res.affected) throw new BadRequestException('You already rated this ride');

    const toUserId = (isPassenger ? ride.driverId : ride.passengerId)!;
    const tip = isPassenger ? Math.round(dto.tip ?? 0) : 0;
    if (tip > 0) {
      if ((await this.wallet.balance(user.sub)) < tip) throw new BadRequestException('Not enough wallet balance for this tip');
      await this.wallet.apply(user.sub, -tip, 'TIP', id, 'Tip to driver');
      await this.wallet.apply(toUserId, tip, 'TIP', id, 'Tip from passenger');
    }
    await this.ratings.save(
      this.ratings.create({ rideId: id, fromUserId: user.sub, toUserId, stars: dto.stars, comment: dto.comment ?? null, tip }),
    );
    const target = await this.users.findOneByOrFail({ id: toUserId });
    const count = target.ratingCount + 1;
    const avg = target.ratingCount === 0 ? dto.stars : (target.ratingAvg * target.ratingCount + dto.stars) / count;
    await this.users.update(toUserId, { ratingCount: count, ratingAvg: Math.round(avg * 100) / 100 });
    return { ok: true };
  }

  async raiseSos(user: JwtUser, id: string, dto: SosDto) {
    const ride = await this.rides.findOneBy({ id });
    if (!ride || ![ride.passengerId, ride.driverId].includes(user.sub)) throw new ForbiddenException();
    const driver = ride.driverId ? await this.drivers.findOneBy({ userId: ride.driverId }) : null;
    const event = await this.sos.save(
      this.sos.create({ rideId: id, userId: user.sub, lat: dto.lat ?? driver?.lat ?? ride.pickupLat, lng: dto.lng ?? driver?.lng ?? ride.pickupLng }),
    );
    this.log.warn(`SOS raised on ride ${id} by ${user.name}`);
    this.rt.toAdmins('sos:new', { id: event.id, rideId: id, by: user.name });
    return { ok: true, id: event.id };
  }

  /** Public, read-only view used by the share-trip link. */
  async shared(token: string) {
    const ride = await this.rides.findOneBy({ shareToken: token });
    if (!ride) throw new NotFoundException('This trip link is not valid');
    const v = await this.view(ride.id);
    return {
      status: v.status,
      pickupAddress: v.pickupAddress,
      dropoffAddress: v.dropoffAddress,
      pickupLat: v.pickupLat,
      pickupLng: v.pickupLng,
      dropoffLat: v.dropoffLat,
      dropoffLng: v.dropoffLng,
      passengerName: v.passenger?.name.split(' ')[0],
      driver: v.driver && { name: v.driver.name, ...v.vehicle, lat: v.driverLat, lng: v.driverLng },
      updatedAt: new Date(),
    };
  }

  // ---------- Driver ----------

  async setOnline(driverId: string, dto: OnlineDto) {
    const driver = await this.drivers.findOneByOrFail({ userId: driverId });
    if (dto.online && driver.status !== DriverStatus.APPROVED)
      throw new ForbiddenException(
        driver.status === DriverStatus.PENDING ? 'Your account is waiting for admin approval' : 'Your account is suspended',
      );
    await this.drivers.update(driverId, {
      isOnline: dto.online,
      lat: dto.lat,
      lng: dto.lng,
      location: toPoint(dto.lat, dto.lng),
      locationAt: new Date(),
    });
    if (dto.online) await this.redis.setDriverLocation(driverId, dto.lat, dto.lng);
    else await this.redis.removeDriver(driverId);
    return { online: dto.online };
  }

  async updateLocation(driverId: string, dto: LocationDto) {
    const driver = await this.drivers.findOneByOrFail({ userId: driverId });
    await this.drivers.update(driverId, { lat: dto.lat, lng: dto.lng, location: toPoint(dto.lat, dto.lng), locationAt: new Date() });
    if (driver.isOnline) await this.redis.setDriverLocation(driverId, dto.lat, dto.lng);
    const ride = await this.rides.findOne({ where: { driverId, status: In(ASSIGNED) } });
    if (ride) this.rt.toUser(ride.passengerId, 'driver:location', { rideId: ride.id, lat: dto.lat, lng: dto.lng });
    return { ok: true };
  }

  async accept(driverId: string, id: string) {
    if (await this.rides.existsBy({ driverId, status: In(ASSIGNED) }))
      throw new BadRequestException('Finish your current ride first');
    const res = await this.rides.update(
      { id, status: RideStatus.REQUESTED, offeredDriverId: driverId },
      { status: RideStatus.ACCEPTED, driverId, acceptedAt: new Date(), offeredDriverId: null },
    );
    if (!res.affected) throw new BadRequestException('This ride is no longer available');
    this.clearTimer(id);
    return this.broadcast(id);
  }

  async reject(driverId: string, id: string) {
    const ride = await this.rides.findOneBy({ id, offeredDriverId: driverId, status: RideStatus.REQUESTED });
    if (!ride) return { ok: true };
    await this.passOn(ride, driverId);
    return { ok: true };
  }

  arrive(driverId: string, id: string) {
    return this.advance(driverId, id, RideStatus.ACCEPTED, { status: RideStatus.DRIVER_ARRIVED, arrivedAt: new Date() });
  }

  start(driverId: string, id: string) {
    return this.advance(driverId, id, RideStatus.DRIVER_ARRIVED, { status: RideStatus.IN_PROGRESS, startedAt: new Date() });
  }

  async complete(driverId: string, id: string) {
    const ride = await this.rides.findOneBy({ id, driverId });
    if (!ride) throw new NotFoundException('Ride not found');
    const fare = ride.offeredFare;
    const commission = Math.round((fare * (await this.pricing.commissionPct(ride.vehicleType))) / 100);
    const view = await this.advance(driverId, id, RideStatus.IN_PROGRESS, {
      status: RideStatus.COMPLETED,
      completedAt: new Date(),
      finalFare: fare,
      commission,
    });
    if (ride.paymentMethod === PaymentMethod.WALLET) {
      await this.wallet.apply(ride.passengerId, -fare, 'RIDE_PAYMENT', id, 'Ride payment');
      await this.wallet.apply(driverId, fare - commission, 'RIDE_EARNING', id, 'Ride earning (wallet)');
    } else {
      // Driver keeps the cash; the platform commission is charged to the driver wallet.
      await this.wallet.apply(driverId, -commission, 'COMMISSION', id, 'Commission on cash ride');
    }
    return view;
  }

  async earnings(driverId: string) {
    const sum = async (since: Date) => {
      const row = await this.rides
        .createQueryBuilder('r')
        .select('COUNT(*)', 'trips')
        .addSelect('COALESCE(SUM(r.finalFare - r.commission), 0)', 'net')
        .addSelect('COALESCE(SUM(r.finalFare), 0)', 'gross')
        .addSelect('COALESCE(SUM(r.commission), 0)', 'commission')
        .where('r.driverId = :driverId AND r.status = :s AND r.completedAt >= :since', {
          driverId,
          s: RideStatus.COMPLETED,
          since,
        })
        .getRawOne();
      return { trips: Number(row.trips), net: Number(row.net), gross: Number(row.gross), commission: Number(row.commission) };
    };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const week = new Date(Date.now() - 7 * 24 * 3600 * 1000);
    return { today: await sum(today), week: await sum(week), walletBalance: await this.wallet.balance(driverId) };
  }

  // ---------- Dispatch ----------

  /** Offer the ride to the best nearby driver, or retry until the no-driver timeout. */
  async dispatch(id: string) {
    this.clearTimer(id);
    const ride = await this.rides.findOneBy({ id });
    if (!ride || ride.status !== RideStatus.REQUESTED) return;
    try {
      const driverId = await this.findDriver(ride);
      if (!driverId) {
        if (Date.now() - ride.requestedAt.getTime() > NO_DRIVER_TIMEOUT_MS) {
          const res = await this.rides.update(
            { id, status: RideStatus.REQUESTED },
            { status: RideStatus.NO_DRIVERS_FOUND, offeredDriverId: null, cancelledAt: new Date() },
          );
          if (res.affected) await this.broadcast(id);
          return;
        }
        this.schedule(id, RETRY_MS, () => this.dispatch(id));
        return;
      }
      const res = await this.rides.update(
        { id, status: RideStatus.REQUESTED },
        { offeredDriverId: driverId, offeredAt: new Date() },
      );
      if (!res.affected) return;
      const offer = await this.view(id);
      this.rt.toUser(driverId, 'ride:offer', { ...offer, offerExpiresAt: new Date(Date.now() + OFFER_TIMEOUT_MS) });
      this.schedule(id, OFFER_TIMEOUT_MS, async () => {
        const fresh = await this.rides.findOneBy({ id, offeredDriverId: driverId, status: RideStatus.REQUESTED });
        if (fresh) await this.passOn(fresh, driverId);
      });
    } catch (e) {
      this.log.error(`Dispatch failed for ride ${id}: ${(e as Error).message}`);
      this.schedule(id, RETRY_MS, () => this.dispatch(id));
    }
  }

  private async passOn(ride: Ride, driverId: string) {
    const res = await this.rides.update(
      { id: ride.id, status: RideStatus.REQUESTED, offeredDriverId: driverId },
      { offeredDriverId: null, rejectedDriverIds: [...ride.rejectedDriverIds, driverId] },
    );
    if (!res.affected) return;
    this.rt.toUser(driverId, 'ride:offer-expired', { rideId: ride.id });
    await this.dispatch(ride.id);
  }

  private async findDriver(ride: Ride): Promise<string | null> {
    const skip = new Set(ride.rejectedDriverIds);
    const preferred = this.preferred.get(ride.id);
    this.preferred.delete(ride.id);
    if (preferred && !skip.has(preferred)) {
      skip.add(preferred);
      if (await this.canTake(preferred, ride)) return preferred;
    }
    for (const radius of SEARCH_RADII_KM) {
      const near = await this.redis.nearbyDrivers(ride.pickupLat, ride.pickupLng, radius);
      for (const { id } of near) {
        if (skip.has(id)) continue;
        skip.add(id);
        if (await this.canTake(id, ride)) return id;
      }
    }
    return null;
  }

  private async canTake(id: string, ride: Ride) {
    const d = await this.drivers.findOneBy({ userId: id });
    if (!d || !d.isOnline || d.status !== DriverStatus.APPROVED) {
      if (!d || !d.isOnline) await this.redis.removeDriver(id);
      return false;
    }
    if (d.vehicleType !== ride.vehicleType) return false;
    if (ride.womenOnly && d.user.gender !== 'female') return false;
    const busy =
      (await this.rides.existsBy({ driverId: id, status: In(ASSIGNED) })) ||
      (await this.rides.existsBy({ offeredDriverId: id, status: RideStatus.REQUESTED, id: Not(ride.id) }));
    return !busy;
  }

  // ---------- Helpers ----------

  private async advance(driverId: string, id: string, from: RideStatus, changes: Partial<Ride>) {
    const res = await this.rides.update({ id, driverId, status: from }, changes);
    if (!res.affected) throw new BadRequestException('This action is not allowed at the current ride stage');
    return this.broadcast(id);
  }

  /** Push the latest ride state to the passenger, the driver and admins. */
  private async broadcast(id: string) {
    const v = await this.view(id);
    this.rt.toUser(v.passengerId, 'ride:update', v);
    this.rt.toUser(v.driverId, 'ride:update', v);
    this.rt.toAdmins('ride:update', v);
    return v;
  }

  async view(id: string) {
    const ride = await this.rides.findOneByOrFail({ id });
    const driverId = ride.driverId ?? null;
    const d = driverId ? await this.drivers.findOneBy({ userId: driverId }) : null;
    return {
      ...this.strip(ride),
      vehicle: d && {
        type: d.vehicleType,
        make: d.vehicleMake,
        model: d.vehicleModel,
        color: d.vehicleColor,
        plate: d.plate,
      },
      driverLat: d?.lat ?? null,
      driverLng: d?.lng ?? null,
    };
  }

  private strip(ride: Ride) {
    const { rejectedDriverIds: _r, pickup: _p, dropoff: _d, ...rest } = ride;
    return rest;
  }

  private offerExpiry(ride: Ride) {
    return ride.offeredAt ? new Date(ride.offeredAt.getTime() + OFFER_TIMEOUT_MS) : null;
  }

  private schedule(id: string, ms: number, fn: () => Promise<unknown>) {
    this.clearTimer(id);
    this.timers.set(
      id,
      setTimeout(() => {
        this.timers.delete(id);
        fn().catch((e) => this.log.error(e));
      }, ms),
    );
  }

  private clearTimer(id: string) {
    const t = this.timers.get(id);
    if (t) clearTimeout(t);
    this.timers.delete(id);
  }
}

@ApiTags('rides')
@Controller('rides')
export class RidesController {
  constructor(private rides: RidesService) {}

  @Post('estimate') @Auth() estimate(@Body() dto: RouteDto) {
    return this.rides.estimate(dto);
  }

  @Post() @Auth(Role.PASSENGER) create(@CurrentUser() u: JwtUser, @Body() dto: CreateRideDto) {
    return this.rides.create(u.sub, dto);
  }

  @Get('active') @Auth(Role.PASSENGER, Role.DRIVER) active(@CurrentUser() u: JwtUser) {
    return this.rides.active(u);
  }

  @Get('history') @Auth(Role.PASSENGER, Role.DRIVER) history(@CurrentUser() u: JwtUser) {
    return this.rides.history(u);
  }

  @Get(':id') @Auth() get(@CurrentUser() u: JwtUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.rides.get(u, id);
  }

  @Post(':id/cancel') @Auth(Role.PASSENGER, Role.DRIVER)
  cancel(@CurrentUser() u: JwtUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelDto) {
    return this.rides.cancel(u, id, dto.reason);
  }

  @Post(':id/rate') @Auth(Role.PASSENGER, Role.DRIVER)
  rate(@CurrentUser() u: JwtUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RateDto) {
    return this.rides.rate(u, id, dto);
  }

  @Post(':id/sos') @Auth(Role.PASSENGER, Role.DRIVER)
  sos(@CurrentUser() u: JwtUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SosDto) {
    return this.rides.raiseSos(u, id, dto);
  }

  @Post(':id/accept') @Auth(Role.DRIVER) accept(@CurrentUser() u: JwtUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.rides.accept(u.sub, id);
  }

  @Post(':id/reject') @Auth(Role.DRIVER) reject(@CurrentUser() u: JwtUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.rides.reject(u.sub, id);
  }

  @Post(':id/arrive') @Auth(Role.DRIVER) arrive(@CurrentUser() u: JwtUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.rides.arrive(u.sub, id);
  }

  @Post(':id/start') @Auth(Role.DRIVER) start(@CurrentUser() u: JwtUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.rides.start(u.sub, id);
  }

  @Post(':id/complete') @Auth(Role.DRIVER) complete(@CurrentUser() u: JwtUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.rides.complete(u.sub, id);
  }
}

@ApiTags('drivers')
@Controller('drivers')
export class DriversController {
  constructor(private rides: RidesService) {}

  @Post('online') @Auth(Role.DRIVER) online(@CurrentUser() u: JwtUser, @Body() dto: OnlineDto) {
    return this.rides.setOnline(u.sub, dto);
  }

  @Post('location') @Auth(Role.DRIVER) location(@CurrentUser() u: JwtUser, @Body() dto: LocationDto) {
    return this.rides.updateLocation(u.sub, dto);
  }

  @Get('earnings') @Auth(Role.DRIVER) earnings(@CurrentUser() u: JwtUser) {
    return this.rides.earnings(u.sub);
  }
}

@ApiTags('share')
@Controller('share')
export class ShareController {
  constructor(private rides: RidesService) {}

  @Get(':token') get(@Param('token') token: string) {
    return this.rides.shared(token);
  }
}
