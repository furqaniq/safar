import { Controller, Get, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminController } from './admin';
import { AuthController, AuthGuard, AuthService } from './auth';
import { ENTITIES } from './entities';
import { RealtimeGateway, RedisService } from './infra';
import { PricingService, WalletController, WalletService } from './pricing-wallet';
import { DriversController, RidesController, RidesService, ShareController } from './rides';
import { SeedService } from './seed.service';
import { SimController, SimService } from './sim';

@Controller()
class HealthController {
  @Get('health') health() {
    return { ok: true, time: new Date() };
  }
}

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      url: process.env.DATABASE_URL ?? 'postgres://ride:ride@localhost:5432/ride',
      entities: ENTITIES,
      // MVP: schema is synced from entities. Switch to migrations before production.
      synchronize: true,
    }),
    TypeOrmModule.forFeature(ENTITIES),
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
      signOptions: { expiresIn: '7d' },
    }),
  ],
  controllers: [HealthController, AuthController, RidesController, DriversController, ShareController, WalletController, AdminController, SimController],
  providers: [AuthService, AuthGuard, RedisService, RealtimeGateway, PricingService, WalletService, RidesService, SeedService, SimService],
})
export class AppModule {}
