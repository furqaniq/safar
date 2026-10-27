import {
  applyDecorators,
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  createParamDecorator,
  ExecutionContext,
  Get,
  Injectable,
  Post,
  SetMetadata,
  UnauthorizedException,
  ForbiddenException,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { LoginDto, RegisterDto } from './dto';
import { Driver, DriverStatus, Role, User } from './entities';

export type JwtUser = { sub: string; role: Role; name: string };

const ROLES_KEY = 'roles';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwt: JwtService, private reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    const header: string = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new UnauthorizedException('Please log in');
    try {
      req.user = this.jwt.verify<JwtUser>(token);
    } catch {
      throw new UnauthorizedException('Session expired, please log in again');
    }
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (roles?.length && !roles.includes(req.user.role)) throw new ForbiddenException('Not allowed for your role');
    return true;
  }
}

/** Require a logged-in user, optionally restricted to the given roles. */
export const Auth = (...roles: Role[]) =>
  applyDecorators(SetMetadata(ROLES_KEY, roles), UseGuards(AuthGuard), ApiBearerAuth());

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): JwtUser => ctx.switchToHttp().getRequest().user,
);

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Driver) private drivers: Repository<Driver>,
    private jwt: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase().trim();
    if (await this.users.existsBy({ email })) throw new BadRequestException('An account with this email already exists');
    const user = await this.users.save(
      this.users.create({
        role: dto.role,
        name: dto.name.trim(),
        email,
        phone: dto.phone ?? null,
        gender: dto.gender ?? 'male',
        passwordHash: await bcrypt.hash(dto.password, 10),
      }),
    );
    if (dto.role === Role.DRIVER) {
      await this.drivers.save(
        this.drivers.create({
          userId: user.id,
          status: DriverStatus.PENDING,
          vehicleType: dto.vehicleType,
          vehicleMake: dto.vehicleMake ?? '',
          vehicleModel: dto.vehicleModel ?? '',
          vehicleColor: dto.vehicleColor ?? '',
          plate: dto.plate ?? '',
          licenseNo: dto.licenseNo ?? '',
          cnicNo: dto.cnicNo ?? '',
        }),
      );
    }
    return this.session(user);
  }

  async login(dto: LoginDto) {
    const user = await this.users
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.email = :email', { email: dto.email.toLowerCase().trim() })
      .getOne();
    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash)))
      throw new UnauthorizedException('Wrong email or password');
    return this.session(user);
  }

  async me(userId: string) {
    const user = await this.users.findOneByOrFail({ id: userId });
    const driver = user.role === Role.DRIVER ? await this.drivers.findOneBy({ userId }) : null;
    return { user, driver };
  }

  private session(user: User) {
    const { passwordHash: _, ...safe } = user;
    const token = this.jwt.sign({ sub: user.id, role: user.role, name: user.name } satisfies JwtUser);
    return { token, user: safe };
  }
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Post('register') register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('login') login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Get('me') @Auth() me(@CurrentUser() u: JwtUser) {
    return this.auth.me(u.sub);
  }
}
