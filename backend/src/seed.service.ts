import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { Driver, DriverStatus, PricingConfig, Role, User, VehicleType } from './entities';

export const DEMO_PASSWORD = 'Demo@1234';

// Liberty Market, Lahore — demo drivers start here so they're near the preset pickups.
const LIBERTY = { lat: 31.5104, lng: 74.3416 };

const PRICING: Omit<PricingConfig, never>[] = [
  { vehicleType: VehicleType.CAR, baseFare: 150, perKm: 45, perMin: 5, minFare: 250, commissionPct: 10 },
  { vehicleType: VehicleType.MINI, baseFare: 100, perKm: 35, perMin: 4, minFare: 200, commissionPct: 10 },
  { vehicleType: VehicleType.BIKE, baseFare: 60, perKm: 20, perMin: 2, minFare: 100, commissionPct: 10 },
];

type DemoDriver = Partial<Driver> & { status: DriverStatus };
const DEMO: { email: string; name: string; role: Role; gender: string; phone: string; wallet: number; driver?: DemoDriver }[] = [
  { email: 'passenger@demo.com', name: 'Ayesha Khan', role: Role.PASSENGER, gender: 'female', phone: '03001234567', wallet: 5000 },
  {
    email: 'driver@demo.com', name: 'Ali Raza', role: Role.DRIVER, gender: 'male', phone: '03007654321', wallet: 0,
    driver: { status: DriverStatus.APPROVED, vehicleType: VehicleType.CAR, vehicleMake: 'Toyota', vehicleModel: 'Corolla', vehicleColor: 'White', plate: 'LEA-1234', licenseNo: 'LHR-998877', cnicNo: '35202-1234567-1' },
  },
  {
    email: 'driver2@demo.com', name: 'Sara Ahmed', role: Role.DRIVER, gender: 'female', phone: '03111234567', wallet: 0,
    driver: { status: DriverStatus.APPROVED, vehicleType: VehicleType.CAR, vehicleMake: 'Suzuki', vehicleModel: 'Cultus', vehicleColor: 'Silver', plate: 'LEB-5678', licenseNo: 'LHR-112233', cnicNo: '35202-7654321-2' },
  },
  {
    email: 'pending@demo.com', name: 'Usman Tariq', role: Role.DRIVER, gender: 'male', phone: '03211234567', wallet: 0,
    driver: { status: DriverStatus.PENDING, vehicleType: VehicleType.BIKE, vehicleMake: 'Honda', vehicleModel: 'CD 70', vehicleColor: 'Red', plate: 'LEC-9012', licenseNo: 'LHR-445566', cnicNo: '35202-1112223-3' },
  },
  { email: 'admin@demo.com', name: 'Admin', role: Role.ADMIN, gender: 'male', phone: '03000000000', wallet: 0 },
];

@Injectable()
export class SeedService {
  private log = new Logger('Seed');

  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Driver) private drivers: Repository<Driver>,
    @InjectRepository(PricingConfig) private pricing: Repository<PricingConfig>,
  ) {}

  async seedIfEmpty() {
    if ((await this.users.count()) === 0) await this.seed();
  }

  /** Idempotent: creates missing demo accounts/pricing and resets demo passwords. */
  async seed() {
    for (const p of PRICING) if (!(await this.pricing.existsBy({ vehicleType: p.vehicleType }))) await this.pricing.save(p);

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    for (const d of DEMO) {
      let user = await this.users.findOneBy({ email: d.email });
      if (!user) {
        user = await this.users.save(
          this.users.create({ email: d.email, name: d.name, role: d.role, gender: d.gender, phone: d.phone, walletBalance: d.wallet, passwordHash }),
        );
      } else {
        await this.users.update(user.id, { passwordHash });
      }
      if (d.driver && !(await this.drivers.existsBy({ userId: user.id }))) {
        await this.drivers.save(this.drivers.create({ userId: user.id, ...d.driver, lat: LIBERTY.lat, lng: LIBERTY.lng }));
      }
    }
    this.log.log(`Demo data ready. Accounts: ${DEMO.map((d) => d.email).join(', ')} / ${DEMO_PASSWORD}`);
  }
}
