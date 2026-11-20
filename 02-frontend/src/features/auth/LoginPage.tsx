/**
 * Kirish sahifasi.
 *
 * Markup: `01-figma-dizayn/frames/01-kirish.html` ning o'ng paneli — chap
 * brend paneli `AuthLayout` da aynan shu maketdan allaqachon yozilgan.
 */
import { Fragment, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff } from 'lucide-react';
import { Button, Checkbox, Field, Input, toast } from '@/shared/ui';
import { apiErrorMessage, IS_MOCK_MODE } from '@/shared/lib/api';
import { useAuth } from './auth.store';

const loginSchema = z.object({
  email: z.string().email("Email formati noto'g'ri"),
  password: z.string().min(6, "Parol kamida 6 belgidan iborat bo'lishi kerak"),
  remember: z.boolean().optional(),
});

type LoginForm = z.infer<typeof loginSchema>;

interface DemoAccount {
  role: string;
  email: string;
}

const DEMO_PASSWORD = "Parol123!";

const DEMO_ACCOUNTS: DemoAccount[] = [
  { role: 'Administrator', email: 'admin@binokor.uz' },
  { role: 'Menejer', email: 'menejer@binokor.uz' },
  { role: 'Omborchi', email: 'omborchi@binokor.uz' },
  { role: 'Sotuvchi', email: 'sotuvchi@binokor.uz' },
];

export default function LoginPage() {
  const navigate = useNavigate();
  const login = useAuth((s) => s.login);
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    // Demo email faqat mock rejimida oldindan to'ldiriladi — real (production)
    // rejimda hech qanday hisob ma'lumoti ko'rsatma sifatida chiqarilmaydi.
    defaultValues: { email: IS_MOCK_MODE ? 'admin@binokor.uz' : '', password: '', remember: true },
  });

  async function performLogin(email: string, password: string) {
    setServerError(null);
    try {
      await login(email, password);
      toast.success('Xush kelibsiz!');
      navigate('/');
    } catch (err) {
      const message = apiErrorMessage(err);
      setServerError(message);
      toast.error(message);
    }
  }

  const onSubmit = (values: LoginForm) => performLogin(values.email, values.password);

  function fillDemoAccount(email: string) {
    setValue('email', email);
    setValue('password', DEMO_PASSWORD);
  }

  return (
    <>
      <div className="auth-card">
        <div className="auth-card__head">
          <img className="auth-logo" src="/binokor-logo.svg" alt="Binokor POS System" />
          <h1 className="t-h1">Tizimga kirish</h1>
          <p className="page-subtitle">Hisobingizga kirib, ishni davom ettiring</p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit(onSubmit)} noValidate>
          <Field label="Email" htmlFor="login-email" error={errors.email?.message}>
            <Input
              id="login-email"
              type="email"
              placeholder="email@binokor.uz"
              invalid={!!errors.email}
              autoComplete="email"
              {...register('email')}
            />
          </Field>

          <Field label="Parol" htmlFor="login-password" error={errors.password?.message}>
            <div className="auth-input-wrap">
              <Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Parolingizni kiriting"
                invalid={!!errors.password}
                autoComplete="current-password"
                {...register('password')}
              />
              <button
                type="button"
                className="auth-input-eye"
                style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }}
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Parolni berkitish' : "Parolni ko'rsatish"}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Field>

          <div className="auth-row">
            <Checkbox label="Meni eslab qol" defaultChecked {...register('remember')} />
            <button
              type="button"
              className="auth-link"
              style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }}
              onClick={() => toast.info('Parolni tiklash uchun administratorga murojaat qiling')}
            >
              Parolni unutdingizmi?
            </button>
          </div>

          {serverError ? (
            <p className="field__error" role="alert">{serverError}</p>
          ) : null}

          <Button type="submit" variant="primary" size="lg" block loading={isSubmitting}>
            Kirish
          </Button>

          {IS_MOCK_MODE ? (
            <>
              <div className="auth-divider">
                <span className="auth-divider__line" />
                <span>yoki</span>
                <span className="auth-divider__line" />
              </div>

              <Button
                type="button"
                variant="secondary"
                size="lg"
                block
                loading={isSubmitting}
                onClick={() => performLogin('admin@binokor.uz', DEMO_PASSWORD)}
              >
                Demo hisob bilan kirish
              </Button>
            </>
          ) : null}
        </form>

        <p className="auth-switch">
          Hisobingiz yo'qmi? <Link className="auth-link" to="/register">Ro'yxatdan o'tish</Link>
        </p>
      </div>

      {/* Demo hisob ko'rsatmalari FAQAT mock (demo) rejimida chiqadi — real
          rejimda hech qanday parol/hisob ma'lumoti ekranga chiqarilmaydi. */}
      {IS_MOCK_MODE ? (
        <div className="auth-demo">
          <div className="auth-demo__title">Demo hisoblar</div>
          <div className="auth-demo__table">
            <span className="auth-demo__head">Rol</span>
            <span className="auth-demo__head">Email</span>
            <span className="auth-demo__head">Parol</span>

            {DEMO_ACCOUNTS.map((account) => (
              <Fragment key={account.email}>
                <button
                  type="button"
                  className="auth-demo__cell auth-demo__cell--role bg-transparent border-0 text-left cursor-pointer"
                  onClick={() => fillDemoAccount(account.email)}
                  title="Bosing — forma to'ldiriladi"
                >
                  {account.role}
                </button>
                <span className="auth-demo__cell cursor-pointer" onClick={() => fillDemoAccount(account.email)}>
                  {account.email}
                </span>
                <span className="auth-demo__cell cursor-pointer" onClick={() => fillDemoAccount(account.email)}>
                  {DEMO_PASSWORD}
                </span>
              </Fragment>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}
