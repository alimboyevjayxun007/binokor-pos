/**
 * Card payment through the Payme Subscribe API: invoice -> card -> SMS code ->
 * verify -> pay. Card number, expiry, code and token live only in this
 * component's state: nothing is logged, written to storage or kept in the query
 * cache, and every field is wiped on success, on close and on unmount.
 */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Field, Input, Modal, toast } from '@/shared/ui';
import { refreshUser } from '@/features/auth/auth.store';
import { formatMoney } from '@/shared/lib/format';
import type { InvoiceView, TariffView } from '@/shared/types/subscription';
import { createCard, createInvoice, payByCard, requestCardCode, verifyCard } from './subscription.api';
import { cleanCardNumber, cleanExpire, isValidExpire, paymentErrorMessage } from './subscription.util';

type Step = 'card' | 'code' | 'done';

export function CardPaymentModal({ tariff, onClose }: { tariff: TariffView | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>('card');
  const [number, setNumber] = useState('');
  const [expire, setExpire] = useState('');
  const [code, setCode] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The token and the invoice are not rendered, so refs avoid keeping them in React state.
  const tokenRef = useRef<string | null>(null);
  const invoiceRef = useRef<InvoiceView | null>(null);

  function wipe() {
    setNumber('');
    setExpire('');
    setCode('');
    setPhone('');
    tokenRef.current = null;
    invoiceRef.current = null;
  }

  useEffect(() => wipe, []);

  function close() {
    wipe();
    setStep('card');
    setError(null);
    onClose();
  }

  async function submitCard() {
    if (!tariff) return;
    if (number.length !== 16) return setError("Karta raqami 16 ta raqamdan iborat bo'lishi kerak.");
    if (!isValidExpire(expire)) return setError("Amal qilish muddatini MMYY ko'rinishida kiriting.");
    setError(null);
    setBusy(true);
    try {
      invoiceRef.current ??= await createInvoice(tariff.id);
      const card = await createCard(number, expire);
      tokenRef.current = card.token;
      const sent = await requestCardCode(card.token);
      setPhone(sent.phone);
      // The card is registered with Payme now; the raw data is no longer needed.
      setNumber('');
      setExpire('');
      setStep('code');
    } catch (err) {
      setError(paymentErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    if (!tokenRef.current) return;
    setError(null);
    setBusy(true);
    try {
      const sent = await requestCardCode(tokenRef.current);
      setPhone(sent.phone);
      toast.info('SMS-kod qayta yuborildi');
    } catch (err) {
      setError(paymentErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitCode() {
    const token = tokenRef.current;
    const invoice = invoiceRef.current;
    if (!token || !invoice) return;
    if (!/^\d{4,8}$/.test(code)) return setError("SMS-kodni to'g'ri kiriting.");
    setError(null);
    setBusy(true);
    try {
      const verified = await verifyCard(token, code);
      const result = await payByCard(invoice.id, verified.token ?? token);
      wipe();
      if (result.paid) {
        setStep('done');
        toast.success("To'lov qabul qilindi", 'Obuna muddati uzaytirildi.');
        await qc.invalidateQueries({ queryKey: ['subscription'] });
        // The restriction flag lives in the auth store, so the user is reloaded explicitly.
        await refreshUser();
      } else {
        setError("To'lov hali tasdiqlanmadi. Hisob-fakturalar ro'yxatini tekshiring.");
        setStep('card');
      }
    } catch (err) {
      setError(paymentErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const title = tariff ? `Karta bilan to'lash — ${tariff.name}` : "Karta bilan to'lash";

  return (
    <Modal
      open={tariff !== null}
      onClose={close}
      title={title}
      footer={
        step === 'done' ? (
          <Button variant="primary" onClick={close}>Yopish</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={close}>Bekor qilish</Button>
            {step === 'card' ? (
              <Button variant="primary" loading={busy} onClick={submitCard}>SMS-kod olish</Button>
            ) : (
              <Button variant="primary" loading={busy} onClick={submitCode}>To'lash</Button>
            )}
          </>
        )
      }
    >
      {tariff ? <p className="t-body mb-3">To'lov summasi: <strong>{formatMoney(tariff.price)}</strong></p> : null}

      {step === 'card' ? (
        <div className="flex flex-col gap-3">
          <Field label="Karta raqami" htmlFor="card-number">
            <Input
              id="card-number" inputMode="numeric" autoComplete="off" placeholder="8600 0000 0000 0000"
              value={number.replace(/(\d{4})(?=\d)/g, '$1 ')}
              onChange={(e) => setNumber(cleanCardNumber(e.target.value))}
            />
          </Field>
          <Field label="Amal qilish muddati (MMYY)" htmlFor="card-expire" hint="Masalan: 1229">
            <Input
              id="card-expire" inputMode="numeric" autoComplete="off" placeholder="MMYY" maxLength={4}
              value={expire}
              onChange={(e) => setExpire(cleanExpire(e.target.value))}
            />
          </Field>
        </div>
      ) : null}

      {step === 'code' ? (
        <div className="flex flex-col gap-3">
          <p className="t-small muted">SMS-kod {phone ? `${phone} raqamiga ` : ''}yuborildi.</p>
          <Field label="SMS-kod" htmlFor="card-code">
            <Input
              id="card-code" inputMode="numeric" autoComplete="one-time-code" maxLength={8}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
          </Field>
          <div>
            <Button variant="ghost" size="sm" onClick={resendCode} disabled={busy}>Kodni qayta yuborish</Button>
          </div>
        </div>
      ) : null}

      {step === 'done' ? <p className="t-body">To'lov muvaffaqiyatli amalga oshirildi.</p> : null}

      {error ? <p className="field__error mt-3" role="alert">{error}</p> : null}
    </Modal>
  );
}
