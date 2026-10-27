import { BadRequestException, Body, Controller, Get, Injectable, Logger, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Auth, CurrentUser, JwtUser } from './auth';
import { RouteDto, TopUpDto } from './dto';
import { PricingConfig, User, VehicleType, WalletTransaction } from './entities';

export type Estimate = {
  distanceM: number;
  durationS: number;
  /** Route polyline as [lat, lng] pairs; null when the routing service was unavailable. */
  geometry: [number, number][] | null;
  fares: Record<VehicleType, number>;
};

const OSRM_URL = process.env.OSRM_URL ?? 'https://router.project-osrm.org';

function haversineM(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

@Injectable()
export class PricingService {
  private log = new Logger('Pricing');

  constructor(@InjectRepository(PricingConfig) private configs: Repository<PricingConfig>) {}

  async estimate(r: RouteDto): Promise<Estimate> {
    const route = await this.route(r);
    const configs = await this.configs.find();
    const fares = {} as Record<VehicleType, number>;
    for (const c of configs) fares[c.vehicleType] = this.fare(c, route.distanceM, route.durationS);
    return { ...route, fares };
  }

  fare(c: PricingConfig, distanceM: number, durationS: number) {
    const raw = c.baseFare + c.perKm * (distanceM / 1000) + c.perMin * (durationS / 60);
    return Math.round(Math.max(c.minFare, raw) / 10) * 10;
  }

  commissionPct(type: VehicleType) {
    return this.configs.findOneBy({ vehicleType: type }).then((c) => c?.commissionPct ?? 10);
  }

  /** Road route from OSRM; falls back to a straight-line estimate if it can't be reached. */
  private async route(r: RouteDto) {
    const coords = `${r.pickupLng},${r.pickupLat};${r.dropoffLng},${r.dropoffLat}`;
    // The public OSRM server drops requests now and then, so try twice before falling back.
    for (const attempt of [1, 2]) {
      try {
        const res = await fetch(`${OSRM_URL}/route/v1/driving/${coords}?overview=full&geometries=geojson`, {
          signal: AbortSignal.timeout(5000),
        });
        const body = (await res.json()) as any;
        const best = body.routes?.[0];
        if (best) {
          return {
            distanceM: Math.round(best.distance),
            durationS: Math.round(best.duration),
            geometry: (best.geometry.coordinates as [number, number][]).map(([lng, lat]) => [lat, lng] as [number, number]),
          };
        }
      } catch (e) {
        this.log.warn(`OSRM attempt ${attempt} failed: ${(e as Error).message}`);
      }
    }
    this.log.warn('OSRM unavailable, using straight-line estimate');
    const distanceM = Math.round(haversineM(r.pickupLat, r.pickupLng, r.dropoffLat, r.dropoffLng) * 1.3);
    return { distanceM, durationS: Math.round(distanceM / (25000 / 3600)), geometry: null };
  }
}

@Injectable()
export class WalletService {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(WalletTransaction) private txs: Repository<WalletTransaction>,
  ) {}

  async apply(userId: string, amount: number, type: string, rideId: string | null, note = '') {
    if (!amount) return;
    await this.users.increment({ id: userId }, 'walletBalance', amount);
    await this.txs.save(this.txs.create({ userId, amount, type, rideId, note }));
  }

  async summary(userId: string) {
    const user = await this.users.findOneByOrFail({ id: userId });
    const transactions = await this.txs.find({ where: { userId }, order: { createdAt: 'DESC' }, take: 50 });
    return { balance: user.walletBalance, transactions };
  }

  async balance(userId: string) {
    return (await this.users.findOneByOrFail({ id: userId })).walletBalance;
  }
}

@ApiTags('wallet')
@Controller('wallet')
export class WalletController {
  constructor(private wallet: WalletService) {}

  @Get() @Auth() get(@CurrentUser() u: JwtUser) {
    return this.wallet.summary(u.sub);
  }

  /** Demo-only top-up. Real top-ups (JazzCash/Easypaisa/card) come in V2. */
  @Post('topup') @Auth() async topUp(@CurrentUser() u: JwtUser, @Body() dto: TopUpDto) {
    if (process.env.ALLOW_DEMO_TOPUP === 'false') throw new BadRequestException('Top-up is disabled');
    await this.wallet.apply(u.sub, dto.amount, 'TOPUP', null, 'Demo top-up');
    return this.wallet.summary(u.sub);
  }
}
