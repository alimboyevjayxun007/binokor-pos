import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, Optional, UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type ms from 'ms';
import { DataSource, Repository } from 'typeorm';
import bcrypt from 'bcrypt';
import { Store, User, UserRole, UserStore } from '../../database/entities/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';
import { SubscriptionLimitsService } from '../subscription/subscription-limits.service.js';
import type {
  ChangePasswordDto, LoginDto, RegisterDto, SelectStoreDto, UpdateProfileDto,
} from './dto/auth.dto.js';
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

/**
 * SA-05 (ACCEPTANCE-2.md) — hisob FAOL, parol to'g'ri, LEKIN `user_stores`da
 * nolta qator (va u SUPERADMIN ham EMAS). `PendingRegistrationResult` bilan
 * BIR XIL uslub (token YO'Q, aniq xabar) — lekin ATAYLAB ALOHIDA maydon nomi
 * (`blocked`, `pending` emas): SEC-01dagi "hisob hali tasdiqlanmagan" bilan
 * "hisob faol, lekin muallaq" ikki xil tashxis — frontend buni ANIQ
 * ajratishi uchun shart (bitta "pending" bo'lsa, ikki sababni chalkashtirib
 * qo'yardi).
 */
export interface BlockedLoginResult {
  blocked: true;
  message: string;
}

/**
 * SA-06/A.6 (ACCEPTANCE-2.md) — 2+ FAOL do'konga biriktirilgan foydalanuvchi
 * login qilganda: token HALI YO'Q, do'kon tanlovi kutiladi.
 * `preauth_token` — qisqa muddatli (2 daqiqa), FAQAT `POST /auth/select-store`
 * uchun yaroqli (`JwtStrategy.validate()` boshqa HAR QANDAY endpointda uni
 * rad etadi — `scope: 'pre-auth'`).
 */
export interface PendingStoreSelectionResult {
  pending_store_selection: true;
  stores: Array<{ id: number; name: string }>;
  preauth_token: string;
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
    // ADR-15 — optional so that direct construction in unit tests keeps working.
    @Optional() private readonly limits?: SubscriptionLimitsService,
    @Optional() @InjectDataSource() private readonly dataSource?: DataSource,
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
    // MT-01/A.6 — Bosqich-1'da ko'p-do'konli ro'yxatdan o'tish oqimi (SA-06)
    // hali YO'Q, shuning uchun ochiq ro'yxatdan o'tgan foydalanuvchi
    // "Asosiy do'kon"ga biriktiriladi (MT-08 — ID QATTIQ KODLANMAYDI, nom
    // orqali qidiriladi). Bir nechta do'kon bo'lsa HAM, bu yagona mavjud
    // "standart" — ANIQ backlog (SA-06'gacha).
    const defaultStore = await this.stores.findOne({ where: { name: "Asosiy do'kon" } });
    let saved: User;
    if (defaultStore && this.dataSource) {
      // MT-06 — this request is unauthenticated, so no tenant context exists; `user_stores` is under
      // RLS and the target store is known, so the write runs in exactly THAT store's context
      // (not a full bypass). The user insert and the assignment are one transaction, and an
      // auto-activated account takes a tariff seat under the `store_subscriptions` row lock (M3).
      // A pending (inactive) account does not count; the limit is checked when the ADMIN activates it.
      const storeId = defaultStore.id;
      saved = await runWithTenantContext({ storeId, bypass: false }, () =>
        this.dataSource!.transaction(async (manager) => {
          if (autoActivate) await this.limits?.assertCanAdd(storeId, 'users', manager);
          const created = await manager.getRepository(User).save(user);
          await manager.getRepository(UserStore).save(
            manager.getRepository(UserStore).create({ user_id: created.id, store_id: storeId }),
          );
          return created;
        }));
    } else {
      saved = await this.users.save(user);
      if (defaultStore) {
        await runWithTenantContext({ storeId: defaultStore.id, bypass: false }, () =>
          this.userStores.save(this.userStores.create({ user_id: saved.id, store_id: defaultStore.id })),
        );
      }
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

  async login(dto: LoginDto): Promise<AuthResult | BlockedLoginResult | PendingStoreSelectionResult> {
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

    // SA-05/SA-06 (ACCEPTANCE-2.md, A.4/A.6) — SUPERADMIN uchun `user_stores`
    // tekshiruvi UMUMAN ishlamaydi ("do'konlardan tashqarida", tabiiy nolta
    // qator — `JwtStrategy.validate()` dagi BIR XIL istisno).
    //
    // MUHIM (MT-07 bilan chegara): bu yerda `store.is_active` TEKSHIRILMAYDI
    // — faqat BIRIKTIRISH SONI (0 / 1 / 2+). Do'kon FAOL/NOFAOL ekanligini
    // tekshirish — MT-07/A.3 bo'yicha ATAYLAB keyingi bosqichga qoldirilgan:
    // 1 ta biriktirish uchun `JwtStrategy.validate()` (HAR keyingi so'rovda),
    // 2+ biriktirish uchun `selectStore()` (tanlangan do'kon ANIQ shu yerda
    // tekshiriladi). Agar bu yerda `is_active`ga qarab filtrlansak,
    // `mt07-store-deactivation.e2e-spec.ts`dagi "do'kon nofaol bo'lsa HAM
    // login MUVAFFAQIYATLI, keyingi so'rov 401" invarianti buzilardi (login
    // o'zi "blocked" qaytarib qo'yardi) — SA-05 FAQAT "hali HECH QACHON
    // biriktirilmagan" holatiga tegishli, "endi nofaol" holatiga EMAS.
    if (user.role !== UserRole.SUPERADMIN) {
      const assignments = await runWithTenantContext({ storeId: null, bypass: true }, () =>
        this.userStores.find({ where: { user_id: user.id }, relations: { store: true } }),
      );

      if (assignments.length === 0) {
        // SA-05 — parol TO'G'RI, hisob FAOL, lekin hech qanday do'konga
        // biriktirilmagan. SEC-01dagi "is_active=false" bilan BIR XIL
        // `loginAttempts` siyosati — bu muvaffaqiyat HAM, xato HAM emas
        // (hisob haqiqiy, lekin kirish berilmaydi), shuning uchun
        // success/failure hisoblagichi o'zgarmaydi.
        return {
          blocked: true,
          message: "Sizga hali hech qanday do'kon biriktirilmagan. Administratorga murojaat qiling.",
        };
      }

      if (assignments.length > 1) {
        // SA-06/A.6 — 2+ do'kon: parol TO'G'RI tasdiqlangan (haqiqiy
        // progress), shuning uchun `recordSuccess` — lekin YAKUNIY token
        // HALI chiqarilmaydi, faqat qisqa muddatli pre-auth token
        // (`POST /auth/select-store` uchun, boshqa HECH BIR endpointda
        // ishlamaydi — `JwtStrategy.validate()`). Nofaol do'kon HAM
        // ro'yxatda ko'rsatiladi (MT-07 ruhi — rad etish TANLASHDA, oldindan
        // yashirish emas); `selectStore()` uni ANIQ 403 bilan rad etadi.
        this.loginAttempts.recordSuccess(dto.email);
        const preauth_token = await this.jwt.signAsync(
          { sub: user.id, email: user.email, role: user.role, scope: 'pre-auth' } as JwtPayload,
          { expiresIn: '2m' },
        );
        return {
          pending_store_selection: true,
          stores: assignments.map((a) => ({ id: a.store_id, name: a.store!.name })),
          preauth_token,
        };
      }
    }

    this.loginAttempts.recordSuccess(dto.email);
    return { ...(await this.issueTokens(user)), user: await this.findById(user.id) };
  }

  /**
   * SA-06 (ACCEPTANCE-2.md, A.6) — `POST /auth/select-store`: 2+ do'konli
   * foydalanuvchi `login()` dan olgan pre-auth tokeni + tanlagan `store_id`
   * bilan YAKUNIY tokenni oladi. Guard zanjiridan TASHQARIDA (`@Public()`),
   * shuning uchun pre-auth token bu yerda QO'LDA tekshiriladi.
   */
  async selectStore(dto: SelectStoreDto): Promise<AuthResult> {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(dto.preauth_token);
    } catch {
      throw new UnauthorizedException("Tanlov tokeni yaroqsiz yoki muddati tugagan. Qaytadan tizimga kiring.");
    }
    if (payload.scope !== 'pre-auth') {
      throw new UnauthorizedException('Tanlov tokeni yaroqsiz.');
    }

    const user = await this.users.findOne({ where: { id: payload.sub } });
    if (!user || !user.is_active) throw new UnauthorizedException('Foydalanuvchi topilmadi');

    // MT-02/A.3 — `store_id` mijoz so'rovidan kelsa HAM, foydalanuvchi
    // HAQIQATAN shu do'konga (FAOL holda) biriktirilganligi ANIQ tekshiriladi
    // — "aytilgan narsa" emas, "bazadagi haqiqat" tasdiqlanadi.
    const assignment = await runWithTenantContext({ storeId: null, bypass: true }, () =>
      this.userStores.findOne({
        where: { user_id: user.id, store_id: dto.store_id },
        relations: { store: true },
      }),
    );
    if (!assignment || !assignment.store?.is_active) {
      throw new ForbiddenException("Bu do'konga kirish huquqingiz yo'q");
    }

    this.loginAttempts.recordSuccess(user.email);
    return { ...(await this.issueTokens(user, dto.store_id)), user: await this.findById(user.id) };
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

    // SA-06 — refresh tokenida HAM `storeId` bo'lsa (2+ do'konli
    // foydalanuvchi oldin `selectStore()` orqali tanlagan), yangi access
    // token HAM shu do'konni saqlab qolishi SHART — aks holda refresh
    // qilgandan keyin tanlangan do'kon "yo'qolib", eng ilk biriktirilgan
    // do'konga sirpancha qaytib ketardi (bu jim regressiya bo'lardi).
    return this.issueTokens(user, payload.storeId);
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

  /**
   * `storeId` — FAQAT `selectStore()` beradi (SA-06, 2+ do'konli
   * foydalanuvchi ANIQ tanlagan do'kon). Oddiy `login()`/`register()`
   * chaqiruvi bu argumentsiz — token ESKI shaklda (`{sub,email,role}`)
   * qoladi, `JwtStrategy.validate()` eng ilk biriktirilgan do'konni
   * o'zi hisoblaydi (REGRESSIYA yo'q).
   */
  private async issueTokens(user: Pick<User, 'id' | 'email' | 'role'>, storeId?: number): Promise<AuthTokens> {
    const payload: JwtPayload = {
      sub: user.id, email: user.email, role: user.role, ...(storeId !== undefined ? { storeId } : {}),
    };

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
