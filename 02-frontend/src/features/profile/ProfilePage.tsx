/**
 * Profil va sozlamalar sahifasi.
 *
 * Markup: `01-figma-dizayn/frames/12-profil.html`. Maketdagi `.prof-*`
 * klasslari faqat o'sha HTML faylga xos edi (shell.css da yo'q), shu sababli
 * bu sahifada joylashuv uchun Tailwind utility'lar ishlatiladi — ko'rinish
 * (rang, shrift, radius) baribir `shell.css` / dizayn tokenlaridan keladi.
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowDownToLine, ArrowUpFromLine, Camera, Download, LogOut, RefreshCw } from 'lucide-react';
import {
  Avatar, Badge, Breadcrumb, Button, Card, CardBody, CardHeader, Field, Input,
  LoadingBlock, PageHeader, Select, Switch, Tabs, toast,
} from '@/shared/ui';
import type { TabItem } from '@/shared/ui';
import { API_BASE_URL, IS_MOCK_MODE, apiErrorMessage, getItem, getList, patchItem } from '@/shared/lib/api';
import { csvFileName, downloadCsv, type CsvColumn } from '@/shared/lib/csv';
import { formatDate, formatDateTime, formatNumber, formatRelative } from '@/shared/lib/format';
import { MOVEMENT_TYPE_LABEL, USER_ROLE_LABEL } from '@/shared/types/domain';
import type { MovementType, Order, StockMovement, User } from '@/shared/types/domain';
import { can, useAuth } from '@/features/auth/auth.store';

/**
 * O'RQ-547 — xodim o'z shaxsiy ma'lumotlarini eksport qiladi.
 * `password_hash` backend javobida HECH QACHON kelmaydi (`auth.service.ts`
 * `exportMyData`) — shu sababli bu yerda CSV ustunlari orasida ham yo'q.
 */
interface MyDataExport {
  full_name: string;
  email: string;
  phone: string | null;
  role: User['role'];
  created_at: string;
}

const MY_DATA_CSV: CsvColumn<MyDataExport>[] = [
  { header: 'F.I.Sh.', value: (d) => d.full_name },
  { header: 'Email', value: (d) => d.email },
  { header: 'Telefon', value: (d) => d.phone ?? '' },
  { header: 'Rol', value: (d) => USER_ROLE_LABEL[d.role] },
  { header: "Ro'yxatdan o'tgan sana", value: (d) => formatDate(d.created_at) },
];

const PHONE_REGEX = /^\+998\d{9}$/;

const personalSchema = z.object({
  full_name: z.string().min(3, "F.I.Sh. kamida 3 belgidan iborat bo'lishi kerak"),
  email: z.string().email("Email formati noto'g'ri"),
  phone: z
    .union([z.literal(''), z.string().regex(PHONE_REGEX, "Telefon formati noto'g'ri: +998901234567")])
    .optional(),
});
type PersonalForm = z.infer<typeof personalSchema>;

const securitySchema = z
  .object({
    current_password: z.string().min(1, 'Joriy parolni kiriting'),
    new_password: z
      .string()
      .min(8, "Parol kamida 8 belgidan iborat bo'lishi kerak")
      .regex(/[0-9]/, "Parol kamida bitta raqam o'z ichiga olishi kerak")
      .regex(/[A-Za-z]/, "Parol kamida bitta harf o'z ichiga olishi kerak"),
    confirm_password: z.string(),
  })
  .refine((data) => data.new_password === data.confirm_password, {
    message: 'Parollar mos kelmadi',
    path: ['confirm_password'],
  });
type SecurityForm = z.infer<typeof securitySchema>;

type ProfileTab = 'personal' | 'security' | 'notifications' | 'system';

const TAB_ITEMS: readonly TabItem<ProfileTab>[] = [
  { value: 'personal', label: "Shaxsiy ma'lumotlar" },
  { value: 'security', label: 'Xavfsizlik' },
  { value: 'notifications', label: 'Bildirishnomalar' },
  { value: 'system', label: 'Tizim' },
];

const LANGUAGES: readonly { value: string; label: string }[] = [
  { value: 'uz', label: "O'zbekcha" },
  { value: 'ru', label: 'Русский' },
  { value: 'en', label: 'English' },
];

const MOVEMENT_ICON: Record<MovementType, typeof ArrowDownToLine> = {
  KIRIM: ArrowDownToLine,
  CHIQIM: ArrowUpFromLine,
  KORREKSIYA: RefreshCw,
};

interface NotificationState {
  criticalStock: boolean;
  newSale: boolean;
  dailyReport: boolean;
  customerDebt: boolean;
}

/** `navigator.userAgent` dan qisqa, o'qiladigan brauzer nomi ajratib oladi. */
function detectBrowser(userAgent: string): string {
  if (/Edg\//.test(userAgent)) return 'Microsoft Edge';
  if (/OPR\//.test(userAgent)) return 'Opera';
  if (/Chrome\//.test(userAgent)) return 'Google Chrome';
  if (/Firefox\//.test(userAgent)) return 'Mozilla Firefox';
  if (/Safari\//.test(userAgent)) return 'Safari';
  return userAgent.slice(0, 48);
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const logout = useAuth((s) => s.logout);
  const canViewOrders = can(user, 'orders.read');
  const canViewMovements = can(user, 'stock_movements.read');

  const [tab, setTab] = useState<ProfileTab>('personal');
  const [language, setLanguage] = useState('uz');
  const [notifications, setNotifications] = useState<NotificationState>({
    criticalStock: true,
    newSale: true,
    dailyReport: false,
    customerDebt: true,
  });

  const personalForm = useForm<PersonalForm>({
    resolver: zodResolver(personalSchema),
    defaultValues: {
      full_name: user?.full_name ?? '',
      email: user?.email ?? '',
      phone: user?.phone ?? '',
    },
  });

  const resetPersonalForm = personalForm.reset;

  // Foydalanuvchi ma'lumoti keyinroq (restore) yuklansa, forma qiymatlarini yangilaymiz.
  useEffect(() => {
    if (!user) return;
    resetPersonalForm({ full_name: user.full_name, email: user.email, phone: user.phone ?? '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, resetPersonalForm]);

  const securityForm = useForm<SecurityForm>({
    resolver: zodResolver(securitySchema),
    defaultValues: { current_password: '', new_password: '', confirm_password: '' },
  });

  const ordersQuery = useQuery({
    queryKey: ['profile-order-count', user?.id],
    queryFn: () => getList<Order>('/orders', { userId: user?.id, limit: 1 }),
    enabled: canViewOrders,
  });

  const movementsQuery = useQuery({
    queryKey: ['profile-recent-movements'],
    queryFn: () => getList<StockMovement>('/stock-movements', { limit: 4 }),
    enabled: canViewMovements,
  });

  const browserName = useMemo(() => detectBrowser(navigator.userAgent), []);
  const loginTime = useMemo(() => new Date(), []);

  // DIQQAT: bu hook `if (!user) return null` dan OLDIN turishi shart.
  // React hooklari har renderda BIR XIL tartibda chaqirilishi kerak; erta
  // `return` dan keyin turgan hook `user` null bo'lganda o'tkazib yuborilardi
  // va keyingi renderda "Rendered fewer hooks than expected" xatosi chiqardi.
  const changePasswordMutation = useMutation({
    mutationFn: (values: { current_password: string; new_password: string }) =>
      patchItem<{ success: boolean; message?: string }>('/auth/change-password', {
        current_password: values.current_password,
        new_password: values.new_password,
      }),
    onSuccess: () => {
      toast.success("Parol yangilandi");
      securityForm.reset();
    },
    onError: (err) => {
      toast.error(apiErrorMessage(err));
    },
  });

  // O'RQ-547 — xuddi `changePasswordMutation` kabi, `if (!user) return null`
  // dan OLDIN bo'lishi SHART (Rules of Hooks).
  const exportMutation = useMutation({
    mutationFn: () => getItem<MyDataExport>('/auth/me/export'),
    onSuccess: (data) => {
      downloadCsv(csvFileName('mening-malumotlarim'), [data], MY_DATA_CSV);
      toast.success("Ma'lumotlaringiz yuklab olindi");
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  if (!user) return null;

  /** Yopishtirilgan (narrowed) const — quyidagi yopiq funksiyalarda `user` ning
   * `User | null` ekanligi haqida qayta ogohlantirmaslik uchun. */
  const currentUser = user;

  async function onSavePersonal(values: PersonalForm) {
    try {
      const updated = await patchItem<User>('/auth/me', {
        full_name: values.full_name,
        phone: values.phone ? values.phone : null,
      });
      setUser(updated);
      toast.success("O'zgarishlar saqlandi");
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  function cancelPersonal() {
    personalForm.reset({
      full_name: currentUser.full_name,
      email: currentUser.email,
      phone: currentUser.phone ?? '',
    });
  }


  function onSubmitSecurity(values: SecurityForm) {
    changePasswordMutation.mutate({
      current_password: values.current_password,
      new_password: values.new_password,
    });
  }

  function toggleNotification(key: keyof NotificationState, label: string) {
    setNotifications((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      toast.info(next[key] ? `${label} yoqildi` : `${label} o'chirildi`);
      return next;
    });
  }

  async function handleLogoutEverywhere() {
    await logout();
    toast.info('Barcha qurilmalardan chiqdingiz');
    navigate('/login', { replace: true });
  }

  const totalOrders = ordersQuery.data?.meta.total;

  return (
    <div className="col gap-6">
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Profil va sozlamalar' }]} />

      <PageHeader
        title="Profil va sozlamalar"
        subtitle="Shaxsiy ma'lumotlaringiz va tizim sozlamalari"
        actions={
          <>
            <Button variant="secondary" onClick={cancelPersonal}>Bekor qilish</Button>
            <Button
              variant="primary"
              loading={personalForm.formState.isSubmitting}
              onClick={personalForm.handleSubmit(onSavePersonal)}
            >
              O'zgarishlarni saqlash
            </Button>
          </>
        }
      />

      <Tabs items={TAB_ITEMS} value={tab} onChange={setTab} />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="col gap-6">
          {tab === 'personal' ? (
            <Card>
              <CardHeader title="Shaxsiy ma'lumotlar" />
              <CardBody className="col gap-5">
                <div className="flex items-center gap-4">
                  <div className="relative h-20 w-20 flex-shrink-0 overflow-hidden rounded-full">
                    <div className="origin-top-left scale-[2]">
                      <Avatar name={user.full_name} />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Camera size={16} />}
                      disabled
                    >
                      Rasmni o'zgartirish
                    </Button>
                    <span className="t-caption muted">Rasm yuklash keyingi versiyada</span>
                  </div>
                </div>

                <form
                  className="grid grid-cols-1 gap-4 sm:grid-cols-2"
                  onSubmit={personalForm.handleSubmit(onSavePersonal)}
                >
                  <Field
                    label="F.I.Sh."
                    htmlFor="profile-full-name"
                    className="sm:col-span-2"
                    error={personalForm.formState.errors.full_name?.message}
                  >
                    <Input
                      id="profile-full-name"
                      invalid={!!personalForm.formState.errors.full_name}
                      {...personalForm.register('full_name')}
                    />
                  </Field>
                  <Field label="Email" htmlFor="profile-email" error={personalForm.formState.errors.email?.message}>
                    <Input
                      id="profile-email"
                      type="email"
                      disabled
                      readOnly
                      invalid={!!personalForm.formState.errors.email}
                      {...personalForm.register('email')}
                    />
                  </Field>
                  <Field
                    label="Telefon"
                    htmlFor="profile-phone"
                    optional
                    error={personalForm.formState.errors.phone?.message}
                  >
                    <Input
                      id="profile-phone"
                      placeholder="+998901234567"
                      invalid={!!personalForm.formState.errors.phone}
                      {...personalForm.register('phone')}
                    />
                  </Field>
                  <Field label="Rol" htmlFor="profile-role">
                    <Input id="profile-role" value={USER_ROLE_LABEL[user.role]} disabled readOnly />
                  </Field>
                  <Field label="Til" htmlFor="profile-language">
                    <Select
                      id="profile-language"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l.value} value={l.value}>{l.label}</option>
                      ))}
                    </Select>
                  </Field>
                </form>
              </CardBody>
            </Card>
          ) : null}

          {tab === 'security' ? (
            <Card>
              <CardHeader title="Parolni o'zgartirish" />
              <CardBody className="col gap-4">
                <form className="col gap-4" onSubmit={securityForm.handleSubmit(onSubmitSecurity)}>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Field
                      label="Joriy parol"
                      htmlFor="security-current"
                      error={securityForm.formState.errors.current_password?.message}
                    >
                      <Input
                        id="security-current"
                        type="password"
                        invalid={!!securityForm.formState.errors.current_password}
                        {...securityForm.register('current_password')}
                      />
                    </Field>
                    <Field
                      label="Yangi parol"
                      htmlFor="security-new"
                      error={securityForm.formState.errors.new_password?.message}
                    >
                      <Input
                        id="security-new"
                        type="password"
                        invalid={!!securityForm.formState.errors.new_password}
                        {...securityForm.register('new_password')}
                      />
                    </Field>
                    <Field
                      label="Yangi parolni tasdiqlash"
                      htmlFor="security-confirm"
                      error={securityForm.formState.errors.confirm_password?.message}
                    >
                      <Input
                        id="security-confirm"
                        type="password"
                        invalid={!!securityForm.formState.errors.confirm_password}
                        {...securityForm.register('confirm_password')}
                      />
                    </Field>
                  </div>
                  <div>
                    <Button
                      type="submit"
                      variant="secondary"
                      loading={changePasswordMutation.isPending || securityForm.formState.isSubmitting}
                    >
                      Parolni yangilash
                    </Button>
                  </div>
                </form>
              </CardBody>
            </Card>
          ) : null}

          {tab === 'notifications' ? (
            <Card>
              <CardHeader title="Bildirishnomalar" />
              <CardBody className="col gap-4">
                <p className="t-caption muted">Sozlamalar hozircha saqlanmaydi — keyingi versiyada</p>
                <NotificationRow
                  label="Kritik qoldiq haqida ogohlantirish"
                  checked={notifications.criticalStock}
                  onToggle={() => toggleNotification('criticalStock', 'Kritik qoldiq haqida ogohlantirish')}
                />
                <NotificationRow
                  label="Yangi sotuv haqida xabar"
                  checked={notifications.newSale}
                  onToggle={() => toggleNotification('newSale', 'Yangi sotuv haqida xabar')}
                />
                <NotificationRow
                  label="Kunlik hisobot (email)"
                  checked={notifications.dailyReport}
                  onToggle={() => toggleNotification('dailyReport', 'Kunlik hisobot (email)')}
                />
                <NotificationRow
                  label="Mijoz qarzi haqida eslatma"
                  checked={notifications.customerDebt}
                  onToggle={() => toggleNotification('customerDebt', 'Mijoz qarzi haqida eslatma')}
                />
              </CardBody>
            </Card>
          ) : null}

          {tab === 'system' ? (
            <>
              <Card>
                <CardHeader title="Tizim ma'lumotlari" />
                <CardBody className="col gap-3">
                  <p className="t-caption muted">Sozlamalar hozircha saqlanmaydi — keyingi versiyada</p>
                  <SystemRow label="Versiya" value="v0.2.0 (frontend)" />
                  <SystemRow label="Muhit" value={IS_MOCK_MODE ? 'Mock API (demo rejim)' : 'Real API (ishlab chiqarish)'} />
                  <SystemRow label="API manzili" value={API_BASE_URL} />
                  <SystemRow label="Brauzer" value={browserName} />
                </CardBody>
              </Card>

              <Card>
                <CardHeader title="Sessiya" />
                <CardBody className="col gap-4">
                  <p className="t-body muted">
                    Tizimga boshqa qurilma yoki brauzerdan kirgan bo'lsangiz, xavfsizlik uchun barcha
                    seanslarni bir vaqtda yopishingiz mumkin.
                  </p>
                  <div>
                    <Button variant="danger" icon={<LogOut size={16} />} onClick={handleLogoutEverywhere}>
                      Barcha qurilmalardan chiqish
                    </Button>
                  </div>
                </CardBody>
              </Card>
            </>
          ) : null}
        </div>

        <div className="col gap-6">
          <Card>
            <CardHeader title="Hisob holati" />
            <CardBody className="col gap-3">
              <div className="flex items-center justify-between">
                <span className="t-body muted">Holat</span>
                <Badge className="badge--yetkazilgan">Faol</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="t-body muted">Ro'yxatdan o'tgan</span>
                <span className="t-body-strong tabular-nums">{formatDate(user.created_at)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="t-body muted">Oxirgi kirish</span>
                <span className="t-body-strong tabular-nums">{formatDateTime(loginTime)}</span>
              </div>
              {canViewOrders ? (
                <div className="flex items-center justify-between">
                  <span className="t-body muted">Jami sotuvlar</span>
                  <span className="t-body-strong tabular-nums">
                    {ordersQuery.isLoading || totalOrders === undefined ? '—' : `${formatNumber(totalOrders)} ta`}
                  </span>
                </div>
              ) : null}
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 'var(--sp-3)' }}>
                <Button
                  variant="secondary"
                  size="sm"
                  block
                  icon={<Download size={16} />}
                  loading={exportMutation.isPending}
                  onClick={() => exportMutation.mutate()}
                >
                  Mening ma'lumotlarimni yuklab olish
                </Button>
              </div>
            </CardBody>
          </Card>

          {canViewMovements ? (
            <Card>
              <CardHeader title="Oxirgi faoliyat" />
              <CardBody className="col gap-4">
                {movementsQuery.isLoading ? (
                  <LoadingBlock label="Yuklanmoqda..." />
                ) : movementsQuery.data && movementsQuery.data.data.length > 0 ? (
                  movementsQuery.data.data.map((movement) => {
                    const Icon = MOVEMENT_ICON[movement.type];
                    return (
                      <div key={movement.id} className="flex items-start gap-3">
                        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--neutral-100)] text-[var(--neutral-600)]">
                          <Icon size={16} />
                        </span>
                        <div className="col" style={{ gap: 2 }}>
                          <span className="t-small" style={{ fontWeight: 600 }}>
                            {MOVEMENT_TYPE_LABEL[movement.type]} · {movement.product?.name ?? 'Mahsulot'}
                          </span>
                          <span className="t-caption muted">{formatRelative(movement.created_at)}</span>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <span className="t-caption muted">Harakatlar topilmadi</span>
                )}
              </CardBody>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function NotificationRow({
  label, checked, onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="t-body">{label}</span>
      <Switch checked={checked} onChange={onToggle} />
    </div>
  );
}

function SystemRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="t-body muted">{label}</span>
      <span className="t-body-strong tabular-nums">{value}</span>
    </div>
  );
}
