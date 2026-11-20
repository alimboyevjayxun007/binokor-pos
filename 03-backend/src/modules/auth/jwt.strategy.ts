import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserStore } from '../../database/entities/index.js';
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
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('jwt.secret')!,
    });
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
   * Bosqich 1'da SUPERADMIN roli hali yo'q (PRM bosqichida qo'shiladi) va
   * ko'p-do'konli login tanlash (SA-06) hali YO'Q — shuning uchun HAR bir
   * faol foydalanuvchi AYNAN bitta do'konga biriktirilgan deb kutiladi.
   * Agar (A.6 band 2+ bo'lsa) bir nechta qator topilsa — ENG ILK
   * biriktirilgan ('assigned_at' ASC) olinadi (SA-06 implementatsiyasigacha
   * vaqtincha, backlog sifatida qayd etilgan); NOLTA bo'lsa — login login
   * darajasida muvaffaqiyatli bo'lgan bo'lsa ham bu yerda rad etiladi (SA-05
   * sinfidagi "biriktirilmagan foydalanuvchi" holati — Bosqich 1'da amalda
   * yuzaga kelmasligi kerak, chunki har bir yangi foydalanuvchi yaratilgan
   * zahoti bir do'konga biriktiriladi: `UsersService.create`/`AuthService.register`).
   */
  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.users.findOne({
      where: { id: payload.sub },
      select: { id: true, email: true, role: true, is_active: true },
    });

    if (!user) throw new UnauthorizedException('Foydalanuvchi topilmadi');
    if (!user.is_active) throw new UnauthorizedException('Hisobingiz bloklangan');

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

    return { id: user.id, email: user.email, role: user.role, storeId: activeAssignment.store_id };
  }
}
