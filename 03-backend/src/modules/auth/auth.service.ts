import {
  BadRequestException, ConflictException, Injectable, UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type ms from 'ms';
import { Repository } from 'typeorm';
import bcrypt from 'bcrypt';
import { User, UserRole } from '../../database/entities/index.js';
import type { ChangePasswordDto, LoginDto, RegisterDto, UpdateProfileDto } from './dto/auth.dto.js';
import type { JwtPayload } from './jwt.strategy.js';

/** bcrypt murakkablik darajasi — brief 4.1 ga ko'ra 10 round. */
const BCRYPT_ROUNDS = 10;

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
}

export interface AuthResult extends AuthTokens {
  user: User;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResult> {
    const exists = await this.users.findOne({ where: { email: dto.email } });
    if (exists) throw new ConflictException("Bu email allaqachon ro'yxatdan o'tgan");

    const user = this.users.create({
      full_name: dto.full_name,
      email: dto.email,
      password_hash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
      phone: dto.phone ?? null,
      role: dto.role ?? UserRole.SOTUVCHI,
      is_active: true,
    });
    const saved = await this.users.save(user);
    return { ...(await this.issueTokens(saved)), user: await this.findById(saved.id) };
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    // `password_hash` entity'da `select: false` — shuning uchun aniq so'raymiz
    const user = await this.users.findOne({
      where: { email: dto.email },
      select: { id: true, email: true, password_hash: true, role: true, is_active: true },
    });

    // Foydalanuvchi topilmasa ham bir xil xabar — email bazada bor-yo'qligini
    // tashqaridan bilib bo'lmasligi uchun (foydalanuvchi sanash hujumi)
    if (!user || !(await bcrypt.compare(dto.password, user.password_hash))) {
      throw new UnauthorizedException("Email yoki parol noto'g'ri");
    }
    if (!user.is_active) {
      throw new UnauthorizedException('Hisobingiz bloklangan. Administratorga murojaat qiling.');
    }

    return { ...(await this.issueTokens(user)), user: await this.findById(user.id) };
  }

  async refresh(token: string): Promise<AuthTokens> {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token, {
        secret: this.config.get<string>('jwt.refreshSecret'),
      });
    } catch {
      throw new UnauthorizedException("Yangilash tokeni yaroqsiz yoki muddati tugagan");
    }

    const user = await this.users.findOne({ where: { id: payload.sub } });
    if (!user || !user.is_active) throw new UnauthorizedException('Foydalanuvchi topilmadi');

    return this.issueTokens(user);
  }

  async findById(id: number): Promise<User> {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new UnauthorizedException('Foydalanuvchi topilmadi');
    return user;
  }

  async changePassword(userId: number, dto: ChangePasswordDto): Promise<void> {
    const user = await this.users.findOne({
      where: { id: userId },
      select: { id: true, password_hash: true },
    });
    if (!user) throw new UnauthorizedException('Foydalanuvchi topilmadi');

    if (!(await bcrypt.compare(dto.current_password, user.password_hash))) {
      throw new BadRequestException("Joriy parol noto'g'ri");
    }
    if (dto.current_password === dto.new_password) {
      throw new BadRequestException("Yangi parol eskisidan farq qilishi kerak");
    }

    user.password_hash = await bcrypt.hash(dto.new_password, BCRYPT_ROUNDS);
    await this.users.save(user);
  }

  async updateProfile(userId: number, dto: UpdateProfileDto): Promise<User> {
    const user = await this.findById(userId);

    if (dto.full_name !== undefined) {
      user.full_name = dto.full_name;
    }
    if (dto.phone !== undefined) {
      user.phone = dto.phone ? dto.phone : null;
    }

    return this.users.save(user);
  }

  private async issueTokens(user: Pick<User, 'id' | 'email' | 'role'>): Promise<AuthTokens> {
    const payload: JwtPayload = { sub: user.id, email: user.email, role: user.role };

    const [access_token, refresh_token] = await Promise.all([
      this.jwt.signAsync(payload),
      this.jwt.signAsync(payload, {
        secret: this.config.get<string>('jwt.refreshSecret')!,
        // `ms.StringValue` — `@nestjs/jwt` kutadigan tip ('7d', '15m' kabi)
        expiresIn: this.config.get<string>('jwt.refreshExpiresIn')! as ms.StringValue,
      }),
    ]);

    return { access_token, refresh_token };
  }
}
