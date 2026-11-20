import {
  BadRequestException, ConflictException, Injectable, UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type ms from 'ms';
import { Repository } from 'typeorm';
import bcrypt from 'bcrypt';
import { Store, User, UserRole, UserStore } from '../../database/entities/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';
import type { ChangePasswordDto, LoginDto, RegisterDto, UpdateProfileDto } from './dto/auth.dto.js';
import type { JwtPayload } from './jwt.strategy.js';
import { LoginAttemptsService } from './login-attempts.service.js';

/** bcrypt murakkablik darajasi — brief 4.1 ga ko'ra 10 round. */
const BCRYPT_ROUNDS = 10;

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
}

export interface AuthResult extends AuthTokens {
  user: User;
}

/**
 * SEC-01 — production rejimida ochiq ro'yxatdan o'tish darhol token
 * qaytarmaydi, faqat ADMIN tasdiqlashini kutish xabarini.
 */
export interface PendingRegistrationResult {
  pending: true;
  message: string;
  user: User;
}

/** Xodimning o'z ma'lumotlarini eksport qilishi (O'RQ-547) — `password_hash` HECH QACHON. */
export interface MyDataExport {
  full_name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  created_at: Date;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Store) private readonly stores: Repository<Store>,
    @InjectRepository(UserStore) private readonly userStores: Repository<UserStore>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly loginAttempts: LoginAttemptsService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResult | PendingRegistrationResult> {
    const exists = await this.users.findOne({ where: { email: dto.email } });
    if (exists) throw new ConflictException("Bu email allaqachon ro'yxatdan o'tgan");

    // SEC-01 — `AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE` production'da Joi
    // (`config/validation.ts`) tomonidan majburan `false`ga o'rnatiladi:
    // ochiq ro'yxatdan o'tish orqali yaratilgan hisob DARHOL faol bo'lmaydi,
    // ADMIN `PATCH /users/:id {is_active:true}` orqali tasdiqlaydi.
    // `development`/`test`da hozirgidek darhol faol (brief 7-bo'lim talabi).
    const autoActivate = this.config.get<boolean>('auth.publicRegisterAutoActivate');

    const user = this.users.create({
      full_name: dto.full_name,
      email: dto.email,
      password_hash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
      phone: dto.phone ?? null,
      role: UserRole.SOTUVCHI,
      is_active: autoActivate,
    });
    const saved = await this.users.save(user);

    // MT-01/A.6 — Bosqich-1'da ko'p-do'konli ro'yxatdan o'tish oqimi (SA-06)
    // hali YO'Q, shuning uchun ochiq ro'yxatdan o'tgan foydalanuvchi
    // "Asosiy do'kon"ga biriktiriladi (MT-08 — ID QATTIQ KODLANMAYDI, nom
    // orqali qidiriladi). Bir nechta do'kon bo'lsa HAM, bu yagona mavjud
    // "standart" — ANIQ backlog (SA-06'gacha).
    const defaultStore = await this.stores.findOne({ where: { name: "Asosiy do'kon" } });
    if (defaultStore) {
      // MT-06 — bu so'rov AUTENTIFIKATSIYASIZ (hali `AuthUser`/`storeId`
      // yo'q), shuning uchun `TenancyInterceptor` hech qanday kontekst
      // o'rnata olmagan (standart — "hech narsa ko'rinmaydi/yozilmaydi").
      // `user_stores` jadvalida RLS bor (26-stores-and-tenancy.sql) —
      // INSERT'ning WITH CHECK qoidasi `store_id = app.current_store_id`ni
      // talab qiladi. Bu yerda MAQSADLI do'kon ANIQ ma'lum (standart
      // "Asosiy do'kon") — to'liq bypass EMAS, aynan shu do'kon konteksti
      // bilan yoziladi (A.3 — "ANIQ chaqiriladigan", eng kichik huquq).
      await runWithTenantContext({ storeId: defaultStore.id, bypass: false }, () =>
        this.userStores.save(this.userStores.create({ user_id: saved.id, store_id: defaultStore.id })),
      );
    }

    if (!autoActivate) {
      return {
        pending: true,
        message: "Hisobingiz yaratildi, administrator tasdiqlashini kuting.",
        user: await this.findById(saved.id),
      };
    }

    return { ...(await this.issueTokens(saved)), user: await this.findById(saved.id) };
  }

  /** O'RQ-547 — xodim o'z shaxsiy ma'lumotlarini eksport qiladi. `password_hash` hech qachon. */
  async exportMyData(userId: number): Promise<MyDataExport> {
    const user = await this.findById(userId);
    return {
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      created_at: user.created_at,
    };
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    // SYS-01 — avval shu email ketma-ket xato urinishlar tufayli vaqtincha
    // bloklanmaganini tekshiramiz (brute-force himoyasi).
    this.loginAttempts.assertNotLocked(dto.email);

    // `password_hash` entity'da `select: false` — shuning uchun aniq so'raymiz
    const user = await this.users.findOne({
      where: { email: dto.email },
      select: { id: true, email: true, password_hash: true, role: true, is_active: true },
    });

    // Foydalanuvchi topilmasa ham bir xil xabar — email bazada bor-yo'qligini
    // tashqaridan bilib bo'lmasligi uchun (foydalanuvchi sanash hujumi)
    if (!user || !(await bcrypt.compare(dto.password, user.password_hash))) {
      this.loginAttempts.recordFailure(dto.email);
      throw new UnauthorizedException("Email yoki parol noto'g'ri");
    }
    if (!user.is_active) {
      throw new UnauthorizedException('Hisobingiz bloklangan. Administratorga murojaat qiling.');
    }

    this.loginAttempts.recordSuccess(dto.email);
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
