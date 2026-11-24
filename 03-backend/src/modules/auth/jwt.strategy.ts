import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RolePermission, User, UserPermission, UserRole, UserStore } from '../../database/entities/index.js';
import type { AuthUser } from '../../common/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';

export interface JwtPayload {
  sub: number;
  email: string;
  role: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(UserStore) private readonly userStores: Repository<UserStore>,
    @InjectRepository(RolePermission) private readonly rolePermissions: Repository<RolePermission>,
    @InjectRepository(UserPermission) private readonly userPermissions: Repository<UserPermission>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('jwt.secret')!,
    });
  }

  /**
   * PRM-02/05 (ACCEPTANCE-2.md, A.5) — effektiv ruxsat formulasi:
   *
   *   effective(user, store) =
   *     (role_permissions[user.role] ∪ user_permissions[grant=true, store])
   *     \ user_permissions[grant=false, store]
   *
   * Aniq REVOKE (`granted=false`) har doim standart GRANTdan USTUN, aniq
   * GRANT standart yo'qlikdan USTUN — shuning uchun avval rol to'plami,
   * so'ng GRANT qo'shiladi, OXIRIDA DENY olib tashlanadi (tartib muhim).
   *
   * `role_permissions` — GLOBAL jadval (`store_id` yo'q, RLS yo'q) —
   * bypasssiz oddiy so'rov xavfsiz. `user_permissions` — RLS ostida
   * (`store_id` bor) — bu yerda (Guard bosqichi, `TenancyInterceptor`
   * HALI kontekst o'rnatmagan) `userStores`ning yuqoridagi so'rovi BILAN
   * BIR XIL sabab bilan ANIQ bypass bilan o'qiladi (A.3 — "ko'rinadigan
   * bypass", xavfsiz: natija FAQAT shu `userId`+`storeId` juftligiga
   * cheklangan, boshqa do'kon ma'lumoti oshkor bo'lmaydi).
   *
   * `storeId === null` — SUPERADMIN (A.4, do'konlardan tashqarida):
   * user-level override tushunchasi yo'q (store yo'q), FAQAT rol
   * standarti (`role_permissions[SUPERADMIN]`) qo'llanadi.
   */
  private async resolveEffectivePermissions(role: UserRole, userId: number, storeId: number | null): Promise<string[]> {
    const roleRows = await this.rolePermissions.find({ where: { role } });
    const effective = new Set(roleRows.map((r) => r.permission_code));

    if (storeId === null) {
      return [...effective];
    }

    const overrides = await runWithTenantContext({ storeId: null, bypass: true }, () =>
      this.userPermissions.find({ where: { user_id: userId, store_id: storeId } }),
    );
    for (const override of overrides) {
      if (override.granted) effective.add(override.permission_code);
      else effective.delete(override.permission_code);
    }
    return [...effective];
  }

  /**
   * Token imzosi to'g'ri bo'lsa ham, foydalanuvchi bazada bor va faol
   * ekanini tekshiramiz — bloklangan xodimning eski tokeni ishlamasligi kerak.
   *
   * MT-02 (ACCEPTANCE-2.md, A.3 — "eng muhim qaror") — `storeId` BU YERDA,
   * HAR so'rovda, DB'dan (`user_stores`) hisoblanadi. JWT payload'da
   * `storeId` UMUMAN YO'Q (atayin — biriktirish o'zgarishi, do'kon
   * bloklanishi kabi hodisalar JWTni qayta chiqarmasdan KEYINGI so'rovning
   * o'zida kuchga kirishi uchun, PRM-05/MT-07 bilan bir xil invariant).
   *
   * PRM/A.4 — SUPERADMIN `user_stores`da NOLTA qator bilan yaratiladi
   * ("do'konlardan tashqarida"), shuning uchun pastdagi "biriktirilmagan
   * foydalanuvchi" rad etilishi UNGA QO'LLANMAYDI — ALOHIDA, oldinroq
   * yo'l bilan: `storeId: null`, faqat rol standarti asosida effektiv
   * ruxsat. Qolgan rollar uchun eski xulq-atvor O'ZGARMAGAN: HAR bir faol
   * foydalanuvchi AYNAN bitta do'konga biriktirilgan deb kutiladi. Agar
   * (A.6 band 2+ bo'lsa) bir nechta qator topilsa — ENG ILK biriktirilgan
   * ('assigned_at' ASC) olinadi (SA-06 implementatsiyasigacha vaqtincha,
   * backlog sifatida qayd etilgan); NOLTA bo'lsa — login darajasida
   * muvaffaqiyatli bo'lgan bo'lsa ham bu yerda rad etiladi (SA-05 sinfidagi
   * "biriktirilmagan foydalanuvchi" holati — Bosqich 1'da amalda yuzaga
   * kelmasligi kerak, chunki har bir yangi foydalanuvchi yaratilgan zahoti
   * bir do'konga biriktiriladi: `UsersService.create`/`AuthService.register`).
   */
  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.users.findOne({
      where: { id: payload.sub },
      select: { id: true, email: true, role: true, is_active: true },
    });

    if (!user) throw new UnauthorizedException('Foydalanuvchi topilmadi');
    if (!user.is_active) throw new UnauthorizedException('Hisobingiz bloklangan');

    if (user.role === UserRole.SUPERADMIN) {
      const permissions = await this.resolveEffectivePermissions(user.role, user.id, null);
      return { id: user.id, email: user.email, role: user.role, storeId: null, permissions };
    }

    // MT-06 — bu `validate()` Guard bosqichida ishlaydi, ya'ni
    // `TenancyInterceptor` HALI RLS kontekstini o'rnatmagan (Interceptor'lar
    // Guard'lardan KEYIN ishlaydi) — aynan shu so'rov esa storeId'ni
    // ANIQLASHGA xizmat qiladi ("qaysi do'konga tegishliman" — tipik
    // "a'zolikni aniqlash" boot-strapping muammosi). ANIQ, ko'rinadigan
    // bypass (A.3 invarianti): `user_id` bo'yicha filtr allaqachon
    // FAQAT shu foydalanuvchining o'z yozuvlariga cheklaydi — store-RLS'ni
    // shu BITTA so'rov uchun chetlab o'tish boshqa do'kon ma'lumotini
    // OSHKOR QILMAYDI (WHERE user_id=X baribir faqat 1 ta foydalanuvchining
    // qatorlarini qaytaradi).
    const assignments = await runWithTenantContext({ storeId: null, bypass: true }, () =>
      this.userStores.find({
        where: { user_id: user.id },
        relations: { store: true },
        order: { assigned_at: 'ASC' },
      }),
    );

    const activeAssignment = assignments.find((a) => a.store?.is_active);
    if (!activeAssignment) {
      // MT-07 — do'kon bloklangan (is_active=false) bo'lsa HAM, SA-05
      // sinfidagi "hali hech qanday do'kon biriktirilmagan" holati bilan
      // BIR XIL yo'l — token berilmaydi, aniq xabar.
      const hasAnyAssignment = assignments.length > 0;
      throw new UnauthorizedException(
        hasAnyAssignment
          ? 'Bu do\'kon faoliyati to\'xtatilgan. Administratorga murojaat qiling.'
          : 'Sizga hali hech qanday do\'kon biriktirilmagan. Administratorga murojaat qiling.',
      );
    }

    const permissions = await this.resolveEffectivePermissions(user.role, user.id, activeAssignment.store_id);
    return { id: user.id, email: user.email, role: user.role, storeId: activeAssignment.store_id, permissions };
  }
}
