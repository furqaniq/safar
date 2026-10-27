import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { DriverStatus, PaymentMethod, Role, VehicleType } from './entities';

export class LoginDto {
  @ApiProperty({ example: 'passenger@demo.com' }) @IsEmail() email: string;
  @ApiProperty({ example: 'Demo@1234' }) @IsString() password: string;
}

export class RegisterDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(80) name: string;
  @ApiProperty() @IsEmail() email: string;
  @ApiProperty() @IsString() @MinLength(6) password: string;
  @ApiProperty({ enum: [Role.PASSENGER, Role.DRIVER] }) @IsIn([Role.PASSENGER, Role.DRIVER]) role: Role;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) phone?: string;
  @ApiPropertyOptional({ enum: ['male', 'female'] }) @IsOptional() @IsIn(['male', 'female']) gender?: string;
  @ApiPropertyOptional({ enum: VehicleType }) @IsOptional() @IsEnum(VehicleType) vehicleType?: VehicleType;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) vehicleMake?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) vehicleModel?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) vehicleColor?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) plate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) licenseNo?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) cnicNo?: string;
}

export class RouteDto {
  @ApiProperty() @IsLatitude() pickupLat: number;
  @ApiProperty() @IsLongitude() pickupLng: number;
  @ApiProperty() @IsLatitude() dropoffLat: number;
  @ApiProperty() @IsLongitude() dropoffLng: number;
}

export class CreateRideDto extends RouteDto {
  @ApiProperty() @IsString() @MaxLength(200) pickupAddress: string;
  @ApiProperty() @IsString() @MaxLength(200) dropoffAddress: string;
  @ApiProperty({ enum: VehicleType }) @IsEnum(VehicleType) vehicleType: VehicleType;
  @ApiProperty({ enum: PaymentMethod }) @IsEnum(PaymentMethod) paymentMethod: PaymentMethod;
  @ApiPropertyOptional({ description: 'Passenger counter-offer, within ±20% of the estimate' })
  @IsOptional()
  @IsNumber()
  offeredFare?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() womenOnly?: boolean;
  @ApiPropertyOptional({ description: 'quoteId from /rides/estimate, locks the quoted price' })
  @IsOptional()
  @IsString()
  quoteId?: string;
}

export class CancelDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) reason?: string;
}

export class RateDto {
  @ApiProperty() @IsInt() @Min(1) @Max(5) stars: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) comment?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(5000) tip?: number;
}

export class LocationDto {
  @ApiProperty() @IsLatitude() lat: number;
  @ApiProperty() @IsLongitude() lng: number;
}

export class SosDto {
  @ApiPropertyOptional() @IsOptional() @IsLatitude() lat?: number;
  @ApiPropertyOptional() @IsOptional() @IsLongitude() lng?: number;
}

export class OnlineDto extends LocationDto {
  @ApiProperty() @IsBoolean() online: boolean;
}

export class TopUpDto {
  @ApiProperty() @IsNumber() @Min(1) @Max(50000) amount: number;
}

export class DriverStatusDto {
  @ApiProperty({ enum: DriverStatus }) @IsEnum(DriverStatus) status: DriverStatus;
}

export class PricingDto {
  @ApiProperty() @IsNumber() @Min(0) baseFare: number;
  @ApiProperty() @IsNumber() @Min(0) perKm: number;
  @ApiProperty() @IsNumber() @Min(0) perMin: number;
  @ApiProperty() @IsNumber() @Min(0) minFare: number;
  @ApiProperty() @IsNumber() @Min(0) @Max(50) commissionPct: number;
}
