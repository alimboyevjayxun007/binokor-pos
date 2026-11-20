/**
 * Ro'yxatdan o'tish sahifasi.
 *
 * Markup: `01-figma-dizayn/frames/02-royxatdan-otish.html` ning o'ng paneli —
 * chap brend paneli `AuthLayout` da allaqachon yozilgan.
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import axios from 'axios';
import { Button, Checkbox, Field, Input, toast } from '@/shared/ui';
import { apiErrorMessage } from '@/shared/lib/api';
import { useAuth } from './auth.store';

const PHONE_REGEX = /^\+998\d{9}$/;

const registerSchema = z
  .object({
    full_name: z.string().min(3, "F.I.Sh. kamida 3 belgidan iborat bo'lishi kerak"),
    email: z.string().email("Email formati noto'g'ri"),
    phone: z
      .union([z.literal(''), z.string().regex(PHONE_REGEX, "Telefon formati noto'g'ri: +998901234567")])
      .optional(),
    password: z
      .string()
      .min(8, "Parol kamida 8 belgidan iborat bo'lishi kerak")
      .regex(/[0-9]/, "Parol kamida bitta raqam o'z ichiga olishi kerak")
      .regex(/[A-Za-z]/, "Parol kamida bitta harf o'z ichiga olishi kerak"),
    confirm: z.string(),
    terms: z.boolean().refine((v) => v === true, {
      message: 'Foydalanish shartlari va Maxfiylik siyosatiga rozilik bildirishingiz kerak',
    }),
  })
  .refine((data) => data.password === data.confirm, {
    message: 'Parollar mos kelmadi',
    path: ['confirm'],
  });

type RegisterForm = z.infer<typeof registerSchema>;

function passwordStrengthScore(password: string): number {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return score;
}

function strengthLabel(score: number): string {
  if (score <= 1) return 'zaif';
  if (score === 2) return "o'rtacha";
  if (score === 3) return 'yaxshi';
  return 'kuchli';
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const register_ = useAuth((s) => s.register);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      full_name: '',
      email: '',
      phone: '',
      password: '',
      confirm: '',
      terms: false,
    },
  });

  const password = useWatch({ control, name: 'password' });
  const strengthScore = useMemo(() => passwordStrengthScore(password ?? ''), [password]);

  // Maxfiylik siyosatiga rozilik bildirilmaguncha hisob yaratish tugmasi
  // bosilsa ham amal qilmaydi (zod validatsiyasi) — qo'shimcha ravishda
  // tugmani vizual/semantik jihatdan ham o'chirib qo'yamiz.
  const termsAccepted = useWatch({ control, name: 'terms' });

  async function onSubmit(values: RegisterForm) {
    setSubmitError(null);
    try {
      const result = await register_({
        full_name: values.full_name,
        email: values.email,
        phone: values.phone ? values.phone : undefined,
        password: values.password,
      });
      if (result.pending) {
        // SEC-01 — production: token yo'q, hisob ADMIN tasdiqlashini kutadi.
        // Foydalanuvchi jim qolmasligi uchun aniq xabar bilan kirish
        // sahifasiga yo'naltiramiz.
        toast.info(result.message);
        navigate('/login', { replace: true });
        return;
      }
      toast.success('Hisob yaratildi. Xush kelibsiz!');
      navigate('/');
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        const message = apiErrorMessage(err);
        setError('email', { message });
        toast.error(message);
        return;
      }
      const message = apiErrorMessage(err);
      setSubmitError(message);
      toast.error(message);
    }
  }

  return (
    <div className="auth-card">
      <div className="auth-card__head">
        <img className="auth-logo" src="/binokor-logo.svg" alt="Binokor POS System" />
        <h1 className="t-h1">Ro'yxatdan o'tish</h1>
        <p className="page-subtitle">Yangi hisob yarating va tizimdan foydalanishni boshlang</p>
      </div>

      <form className="auth-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <Field label="F.I.Sh." htmlFor="reg-full-name" error={errors.full_name?.message}>
          <Input
            id="reg-full-name"
            type="text"
            placeholder="Masalan: Karimova Nilufar"
            invalid={!!errors.full_name}
            autoComplete="name"
            {...register('full_name')}
          />
        </Field>

        <div className="auth-grid-2">
          <Field label="Email" htmlFor="reg-email" error={errors.email?.message}>
            <Input
              id="reg-email"
              type="email"
              placeholder="email@binokor.uz"
              invalid={!!errors.email}
              autoComplete="email"
              {...register('email')}
            />
          </Field>
          <Field label="Telefon" htmlFor="reg-phone" optional error={errors.phone?.message}>
            <Input
              id="reg-phone"
              type="text"
              placeholder="+998901234567"
              invalid={!!errors.phone}
              autoComplete="tel"
              {...register('phone')}
            />
          </Field>
        </div>

        <div className="auth-grid-2">
          <Field label="Parol" htmlFor="reg-password" error={errors.password?.message}>
            <Input
              id="reg-password"
              type="password"
              placeholder="Kamida 8 belgi"
              invalid={!!errors.password}
              autoComplete="new-password"
              {...register('password')}
            />
          </Field>
          <Field label="Parolni tasdiqlash" htmlFor="reg-confirm" error={errors.confirm?.message}>
            <Input
              id="reg-confirm"
              type="password"
              placeholder="Parolni takrorlang"
              invalid={!!errors.confirm}
              autoComplete="new-password"
              {...register('confirm')}
            />
          </Field>
        </div>

        <div className="auth-strength">
          <div className="auth-strength__bars">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`auth-strength__bar ${i < strengthScore ? 'auth-strength__bar--filled' : ''}`} />
            ))}
          </div>
          <span className="auth-strength__text">Parol kuchi: {strengthLabel(strengthScore)}</span>
        </div>

        <Checkbox
          className="auth-terms"
          label={
            <span>
              Foydalanish shartlari va{' '}
              <Link className="auth-link" to="/privacy" target="_blank" rel="noopener noreferrer">
                Maxfiylik siyosati
              </Link>
              ga roziman
            </span>
          }
          {...register('terms')}
        />
        {errors.terms ? <span className="field__error" role="alert">{errors.terms.message}</span> : null}

        {submitError ? <p className="field__error" role="alert">{submitError}</p> : null}

        <Button type="submit" variant="primary" size="lg" block loading={isSubmitting} disabled={!termsAccepted}>
          Hisob yaratish
        </Button>
      </form>

      <p className="auth-switch">
        Hisobingiz bormi? <Link className="auth-link" to="/login">Tizimga kirish</Link>
      </p>
    </div>
  );
}
