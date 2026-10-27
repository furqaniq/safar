import { Body, Controller, Get, NotFoundException, Param, ParseEnumPipe, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThanOrEqual, Repository } from 'typeorm';
import { Auth } from './auth';
import { DriverStatusDto, PricingDto } from './dto';
import { Driver, DriverStatus, PricingConfig, Ride, RideStatus, Role, SosEvent, User, VehicleType } from './entities';
import { RedisService } from './infra';
import { ACTIVE } from './rides';

@ApiTags('admin')
@Controller('admin')
@Auth(Role.ADMIN)
export class AdminController {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Driver) private drivers: Repository<Driver>,
    @InjectRepository(Ride) private rides: Repository<Ride>,
    @InjectRepository(PricingConfig) private pricing: Repository<PricingConfig>,
    @InjectRepository(SosEvent) private sos: Repository<SosEvent>,
    private redis: RedisService,
  ) {}

  @Get('stats') async stats() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const money = await this.rides
      .createQueryBuilder('r')
      .select('COALESCE(SUM(r.finalFare), 0)', 'gmv')
      .addSelect('COALESCE(SUM(r.commission), 0)', 'revenue')
      .where('r.status = :s', { s: RideStatus.COMPLETED })
      .getRawOne();
    return {
      passengers: await this.users.countBy({ role: Role.PASSENGER }),
      drivers: await this.drivers.count(),
      pendingDrivers: await this.drivers.countBy({ status: DriverStatus.PENDING }),
      onlineDrivers: await this.drivers.countBy({ isOnline: true }),
      activeRides: await this.rides.countBy({ status: In(ACTIVE) }),
      completedToday: await this.rides.countBy({ status: RideStatus.COMPLETED, completedAt: MoreThanOrEqual(today) }),
      totalRides: await this.rides.count(),
      gmv: Number(money.gmv),
      revenue: Number(money.revenue),
      openSos: await this.sos.countBy({ status: 'OPEN' }),
    };
  }

  @Get('users') users_() {
    return this.users.find({ order: { createdAt: 'DESC' }, take: 200 });
  }

  @Get('drivers') listDrivers() {
    return this.drivers.find({ order: { status: 'ASC' }, take: 200 });
  }

  @Post('drivers/:id/status') async setDriverStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DriverStatusDto) {
    const driver = await this.drivers.findOneBy({ userId: id });
    if (!driver) throw new NotFoundException('Driver not found');
    const goOffline = dto.status !== DriverStatus.APPROVED;
    await this.drivers.update(id, { status: dto.status, ...(goOffline ? { isOnline: false } : {}) });
    if (goOffline) await this.redis.removeDriver(id);
    return this.drivers.findOneBy({ userId: id });
  }

  @Get('rides') listRides() {
    return this.rides.find({ order: { requestedAt: 'DESC' }, take: 100 });
  }

  @Get('live') async live() {
    const drivers = await this.drivers.findBy({ isOnline: true });
    const rides = await this.rides.findBy({ status: In(ACTIVE) });
    return {
      drivers: drivers.map((d) => ({
        id: d.userId,
        name: d.user.name,
        lat: d.lat,
        lng: d.lng,
        vehicleType: d.vehicleType,
        plate: d.plate,
        busy: rides.some((r) => r.driverId === d.userId),
      })),
      rides: rides.map((r) => ({
        id: r.id,
        status: r.status,
        passenger: r.passenger.name,
        driver: r.driver?.name ?? null,
        pickupLat: r.pickupLat,
        pickupLng: r.pickupLng,
        dropoffLat: r.dropoffLat,
        dropoffLng: r.dropoffLng,
        pickupAddress: r.pickupAddress,
        dropoffAddress: r.dropoffAddress,
      })),
    };
  }

  @Get('pricing') listPricing() {
    return this.pricing.find({ order: { vehicleType: 'ASC' } });
  }

  @Put('pricing/:type') async updatePricing(
    @Param('type', new ParseEnumPipe(VehicleType)) type: VehicleType,
    @Body() dto: PricingDto,
  ) {
    await this.pricing.save({ vehicleType: type, ...dto });
    return this.pricing.findOneBy({ vehicleType: type });
  }

  @Get('sos') listSos() {
    return this.sos.find({ order: { createdAt: 'DESC' }, take: 100 });
  }

  @Post('sos/:id/resolve') async resolveSos(@Param('id', ParseUUIDPipe) id: string) {
    await this.sos.update(id, { status: 'RESOLVED' });
    return this.sos.findOneBy({ id });
  }
}
