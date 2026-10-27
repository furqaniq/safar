import {
  Column,
  ColumnOptions,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryColumn,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum Role {
  PASSENGER = 'PASSENGER',
  DRIVER = 'DRIVER',
  ADMIN = 'ADMIN',
}

export enum DriverStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  SUSPENDED = 'SUSPENDED',
}

export enum VehicleType {
  CAR = 'CAR',
  MINI = 'MINI',
  BIKE = 'BIKE',
}

export enum RideStatus {
  REQUESTED = 'REQUESTED',
  ACCEPTED = 'ACCEPTED',
  DRIVER_ARRIVED = 'DRIVER_ARRIVED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  NO_DRIVERS_FOUND = 'NO_DRIVERS_FOUND',
}

export enum PaymentMethod {
  CASH = 'CASH',
  WALLET = 'WALLET',
}

export type GeoPoint = { type: 'Point'; coordinates: [number, number] };

export const toPoint = (lat: number, lng: number): GeoPoint => ({ type: 'Point', coordinates: [lng, lat] });

// Postgres returns numeric as string; convert back to number.
const money = (): ColumnOptions => ({
  type: 'numeric',
  precision: 12,
  scale: 2,
  default: 0,
  transformer: { to: (v: number) => v, from: (v: string | null) => (v == null ? 0 : Number(v)) },
});

const geography = (): ColumnOptions => ({
  type: 'geography',
  spatialFeatureType: 'Point',
  srid: 4326,
  nullable: true,
  select: false,
});

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'enum', enum: Role }) role: Role;
  @Column() name: string;
  @Index({ unique: true }) @Column() email: string;
  @Column({ type: 'varchar', nullable: true }) phone: string | null;
  @Column({ select: false }) passwordHash: string;
  @Column({ default: 'male' }) gender: string;
  @Column({ type: 'float', default: 5 }) ratingAvg: number;
  @Column({ default: 0 }) ratingCount: number;
  @Column(money()) walletBalance: number;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}

@Entity('drivers')
export class Driver {
  @PrimaryColumn('uuid') userId: string;
  @OneToOne(() => User, { eager: true, onDelete: 'CASCADE' }) @JoinColumn({ name: 'userId' }) user: User;
  @Column({ type: 'enum', enum: DriverStatus, default: DriverStatus.PENDING }) status: DriverStatus;
  @Column({ default: false }) isOnline: boolean;
  @Column({ type: 'enum', enum: VehicleType, default: VehicleType.CAR }) vehicleType: VehicleType;
  @Column({ default: '' }) vehicleMake: string;
  @Column({ default: '' }) vehicleModel: string;
  @Column({ default: '' }) vehicleColor: string;
  @Column({ default: '' }) plate: string;
  @Column({ default: '' }) licenseNo: string;
  @Column({ default: '' }) cnicNo: string;
  @Column({ type: 'float', nullable: true }) lat: number | null;
  @Column({ type: 'float', nullable: true }) lng: number | null;
  @Index({ spatial: true }) @Column(geography()) location: GeoPoint | null;
  @Column({ type: 'timestamptz', nullable: true }) locationAt: Date | null;
}

@Entity('rides')
@Index(['status', 'requestedAt'])
export class Ride {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Index() @Column('uuid') passengerId: string;
  @ManyToOne(() => User, { eager: true }) @JoinColumn({ name: 'passengerId' }) passenger: User;

  @Index() @Column({ type: 'uuid', nullable: true }) driverId: string | null;
  @ManyToOne(() => User, { eager: true, nullable: true }) @JoinColumn({ name: 'driverId' }) driver: User | null;

  @Column({ type: 'enum', enum: VehicleType }) vehicleType: VehicleType;
  @Column({ type: 'enum', enum: RideStatus, default: RideStatus.REQUESTED }) status: RideStatus;

  @Column({ type: 'float' }) pickupLat: number;
  @Column({ type: 'float' }) pickupLng: number;
  @Column() pickupAddress: string;
  @Index({ spatial: true }) @Column(geography()) pickup: GeoPoint | null;
  @Column({ type: 'float' }) dropoffLat: number;
  @Column({ type: 'float' }) dropoffLng: number;
  @Column() dropoffAddress: string;
  @Column(geography()) dropoff: GeoPoint | null;

  @Column({ default: 0 }) distanceM: number;
  @Column({ default: 0 }) durationS: number;
  @Column(money()) estFare: number;
  @Column(money()) offeredFare: number;
  @Column(money()) finalFare: number;
  @Column(money()) commission: number;
  @Column({ type: 'enum', enum: PaymentMethod, default: PaymentMethod.CASH }) paymentMethod: PaymentMethod;
  @Column({ default: false }) womenOnly: boolean;

  // Dispatch state: driver currently being offered the ride, and drivers who declined/timed out.
  @Index() @Column({ type: 'uuid', nullable: true }) offeredDriverId: string | null;
  @Column({ type: 'timestamptz', nullable: true }) offeredAt: Date | null;
  @Column({ type: 'jsonb', default: () => "'[]'" }) rejectedDriverIds: string[];

  @Index({ unique: true }) @Column() shareToken: string;
  @Column({ default: false }) passengerRated: boolean;
  @Column({ default: false }) driverRated: boolean;
  @Column({ type: 'varchar', nullable: true }) cancelledBy: string | null;
  @Column({ type: 'varchar', nullable: true }) cancelReason: string | null;

  @CreateDateColumn({ type: 'timestamptz' }) requestedAt: Date;
  @Column({ type: 'timestamptz', nullable: true }) acceptedAt: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) arrivedAt: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) startedAt: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) completedAt: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) cancelledAt: Date | null;
}

@Entity('ratings')
export class Rating {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column('uuid') rideId: string;
  @Column('uuid') fromUserId: string;
  @Index() @Column('uuid') toUserId: string;
  @Column() stars: number;
  @Column({ type: 'varchar', nullable: true }) comment: string | null;
  @Column(money()) tip: number;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}

@Entity('wallet_transactions')
export class WalletTransaction {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column('uuid') userId: string;
  @Column({ type: 'uuid', nullable: true }) rideId: string | null;
  @Column() type: string;
  @Column(money()) amount: number;
  @Column({ default: '' }) note: string;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}

@Entity('pricing_config')
export class PricingConfig {
  @PrimaryColumn({ type: 'enum', enum: VehicleType }) vehicleType: VehicleType;
  @Column(money()) baseFare: number;
  @Column(money()) perKm: number;
  @Column(money()) perMin: number;
  @Column(money()) minFare: number;
  @Column({ type: 'float', default: 10 }) commissionPct: number;
}

@Entity('sos_events')
export class SosEvent {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') rideId: string;
  @ManyToOne(() => Ride, { eager: true }) @JoinColumn({ name: 'rideId' }) ride: Ride;
  @Column('uuid') userId: string;
  @Column({ type: 'float', nullable: true }) lat: number | null;
  @Column({ type: 'float', nullable: true }) lng: number | null;
  @Column({ default: 'OPEN' }) status: string;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}

export const ENTITIES = [User, Driver, Ride, Rating, WalletTransaction, PricingConfig, SosEvent];
