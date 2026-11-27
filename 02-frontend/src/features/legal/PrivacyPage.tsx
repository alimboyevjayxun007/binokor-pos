/**
 * Maxfiylik siyosati sahifasi (`/privacy`) — O'RQ-547 "Shaxsga doir
 * ma'lumotlar to'g'risida"gi qonun (02.07.2019) talablari.
 *
 * Autentifikatsiyasiz ham ochiladi — `/login` va `/register` sahifalaridagi
 * rozilik havolasi aynan shu yerga yo'naltiradi. Shuning uchun bu marshrut
 * `RequireAuth`/`RequireGuest` ostida EMAS, `router.tsx`da alohida (ochiq)
 * tugun sifatida qo'shiladi.
 *
 * `ACCEPTANCE.md` — "Maxfiylik siyosati sahifasi — mazmuni (O'RQ-547)"
 * bo'limidagi 8 ta majburiy band shu yerda, aynan shu tartibda, ketma-ket
 * bayon etiladi.
 */
import { Link } from 'react-router-dom';
import { Building2 } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/shared/ui';

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby={`privacy-section-${n}`}>
      <h2 id={`privacy-section-${n}`} className="t-h3" style={{ fontWeight: 700 }}>
        {n}. {title}
      </h2>
      <div className="t-body flex flex-col gap-2" style={{ color: 'var(--text-secondary)' }}>
        {children}
      </div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <div
      className="flex flex-col gap-6"
      style={{
        maxWidth: 760, margin: '0 auto', padding: 'var(--sp-8) var(--sp-5)',
      }}
    >
      <div className="flex items-center gap-2">
        <span className="sidebar__logo-mark" aria-hidden style={{ background: 'var(--brand-500)', color: '#fff' }}>
          <Building2 size={18} />
        </span>
        <Link to="/login" className="t-body-strong" style={{ color: 'var(--text-primary)', textDecoration: 'none' }}>
          BINOKOR
        </Link>
      </div>

      <Card>
        <CardHeader title="Maxfiylik siyosati" />
        <CardBody className="flex flex-col gap-6">
          <p className="t-small muted">
            Ushbu hujjat O'zbekiston Respublikasining 2019-yil 2-iyuldagi O'RQ-547-sonli
            "Shaxsga doir ma'lumotlar to'g'risida"gi qonuniga muvofiq, BINOKOR tizimida
            qayta ishlanadigan shaxsiy ma'lumotlar tartibini belgilaydi.
          </p>

          <Section n={1} title="Kim yig'adi">
            <p>
              Shaxsiy ma'lumotlarni BINOKOR qurilish mollari savdosi do'koni yig'adi va
              qayta ishlaydi. Ma'lumotlar do'konning mahalliy serverida (yoki unga
              tenglashtirilgan infratuzilmada) saqlanadi — uchinchi tomon bulut
              xizmatlariga qo'shimcha cheklovsiz uzatilmaydi.
            </p>
          </Section>

          <Section n={2} title="Qaysi ma'lumotlar yig'iladi">
            <p>
              <b>Mijozlar</b> (<code>customers</code> jadvali): F.I.Sh., telefon raqami,
              email, manzil, INN (yuridik shaxslar uchun).
            </p>
            <p>
              <b>Xodimlar</b> (<code>users</code> jadvali): F.I.Sh., telefon raqami,
              email. Parol faqat bir tomonlama shifrlangan (bcrypt hash) holda saqlanadi
              va hech qachon, hech qanday javobda qaytarilmaydi.
            </p>
          </Section>

          <Section n={3} title="Ishlatish maqsadi">
            <p>
              Ma'lumotlar faqat quyidagi maqsadlarda ishlatiladi: sotuvni amalga
              oshirish va rasmiylashtirish, mijoz qarzini (nasiyasini) hisobga olish,
              tovarni yetkazib berish, buxgalteriya va soliq hisobotini tayyorlash.
              Boshqa (masalan, marketing yoki uchinchi shaxslarga sotish) maqsadlarda
              ishlatilmaydi.
            </p>
          </Section>

          <Section n={4} title="Saqlash muddati">
            <p>
              Sotuv va to'lov yozuvlari bilan bog'liq ma'lumotlar buxgalteriya hujjatlari
              sifatida qonunchilikka muvofiq kamida 3–5 yil saqlanadi. Shu muddat
              o'tgandan va faol sotuvlari yopilgandan keyin mijoz o'z ma'lumotlarini
              anonimlashtirishni so'rashi mumkin (7-band).
            </p>
            <p>
              Tizimdagi barcha o'zgartiruvchi amallar (kim, qachon, nimani o'zgartirgani —
              shu jumladan IP manzil) <b>audit jurnalida</b> yoziladi va kamida <b>3 yil
              (1095 kun)</b> saqlanadi — bu muddat ham yuqoridagi buxgalteriya hujjatlari
              muddati bilan uyg'unlashtirilgan va ichki tekshiruv (firibgarlik/xatolikni
              aniqlash) uchun zarur. Belgilangan muddatdan eski yozuvlar davriy ravishda
              avtomatik o'chiriladi — "maqsadga muvofiq muddat" talabiga (O'RQ-547) rioya
              qilingan holda.
            </p>
          </Section>

          <Section n={5} title="Kim ko'radi">
            <p>
              Ma'lumotlarga kirish xodimning roliga qarab cheklangan — ADMIN, MENEJER,
              OMBORCHI va SOTUVCHI uchun turli darajada ko'rinadi (masalan, ta'minotchi
              aloqa ma'lumotlari faqat ADMIN/MENEJER uchun, mijoz pasport/manzil kabi
              ma'lumotlari OMBORCHI uchun qisqartirilgan). To'liq matritsa — tizim
              ichidagi RBAC (rollarga asoslangan ruxsat) qoidalarida belgilangan.
            </p>
            <p>
              Platforma darajasidagi administrator (SUPERADMIN) — faqat
              suiiste'mol/firibgarlikni tekshirish maqsadida, to'liq audit jurnaliga
              kirish huquqiga ega; u do'konning kundalik mijoz/mahsulot ma'lumotiga
              KIRMAYDI.
            </p>
          </Section>

          <Section n={6} title="Foydalanuvchi huquqlari">
            <p>
              Har bir xodim o'z ma'lumotlarini <b>Profil</b> sahifasida (<code>/auth/me</code>)
              ko'rishi va tahrirlashi, shuningdek ularni CSV formatida yuklab olishi
              (eksport qilishi) mumkin.
            </p>
            <p>
              Mijoz o'z ma'lumotlarini o'chirishni so'rashi mumkin: agar sotuv tarixi
              bo'lmasa — ma'lumot butunlay o'chiriladi; sotuv tarixi mavjud bo'lsa,
              buxgalteriya hisobotlarining yaxlitligi saqlanishi uchun ma'lumot
              <b> anonimlashtiriladi</b> (F.I.Sh. "O'chirilgan mijoz" bilan almashtiriladi,
              telefon/email/manzil/INN tozalanadi), sotuv tarixi esa o'zgarishsiz qoladi.
            </p>
          </Section>

          <Section n={7} title="Rozilik">
            <p>
              Ro'yxatdan o'tish formasidagi "Foydalanish shartlari va Maxfiylik
              siyosatiga roziman" katagi ushbu sahifaga bog'langan — xodim ro'yxatdan
              o'tishdan oldin shu siyosat bilan tanishib, unga rozilik bildirishi shart;
              katak belgilanmaguncha hisob yaratish tugmasi ishlamaydi.
            </p>
          </Section>

          <Section n={8} title="Murojaat kontakti">
            <p>
              Shaxsiy ma'lumotlar bo'yicha savol, shikoyat yoki so'rovlar uchun tizim
              administratoriga murojaat qiling: <b>+998 71 200 00 00</b> ·{' '}
              <b>support@binokor.uz</b>.
            </p>
          </Section>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 'var(--sp-4)' }}>
            <p className="t-caption muted">
              Eslatma: ushbu matn yuridik maslahat hisoblanmaydi va faqat BINOKOR
              tizimidagi ma'lumotlarni qayta ishlash amaliyotini tasvirlaydi.
              Qonunchilik yoki ichki jarayonlar o'zgarishi bilan vaqti-vaqti bilan
              qayta ko'rib chiqiladi va yangilanadi.
            </p>
          </div>
        </CardBody>
      </Card>

      <div className="flex items-center justify-center gap-4">
        <Link to="/login" className="auth-link">Kirish sahifasiga qaytish</Link>
        <span className="muted">·</span>
        <Link to="/register" className="auth-link">Ro'yxatdan o'tish</Link>
      </div>
    </div>
  );
}
