/**
 * ADR-13 — "Do'kon rekvizitlari": the legal details printed on every receipt.
 * Everyone who opens the page sees them; only `stores.requisites.manage`
 * (ADMIN by default) may edit.
 */
import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { can, useAuth } from '@/features/auth/auth.store';
import {
  Button, Card, CardBody, CardHeader, ErrorBlock, Field, Input, LoadingBlock,
} from '@/shared/ui';
import type { StoreRequisites } from '@/shared/types/domain';
import { useStoreRequisites, useUpdateStoreRequisites } from './cash-registers.api';
import { requisitesSchema, type RequisitesForm } from './cash-registers.schemas';

const toForm = (r?: StoreRequisites): RequisitesForm => ({
  legal_name: r?.legal_name ?? '',
  inn: r?.inn ?? '',
  address: r?.address ?? '',
  phone: r?.phone ?? '',
});

const orNull = (v: string) => (v.trim() ? v.trim() : null);

export function StoreRequisitesCard() {
  const user = useAuth((s) => s.user);
  const canEdit = can(user, 'stores.requisites.manage');
  const query = useStoreRequisites();
  const update = useUpdateStoreRequisites();

  const form = useForm<RequisitesForm>({ resolver: zodResolver(requisitesSchema), defaultValues: toForm() });
  const { errors } = form.formState;

  const { data } = query;
  useEffect(() => {
    if (data) form.reset(toForm(data));
  }, [data, form]);

  const onSubmit = form.handleSubmit((values) => {
    update.mutate({
      legal_name: orNull(values.legal_name),
      inn: orNull(values.inn),
      address: orNull(values.address),
      phone: orNull(values.phone),
    });
  });

  return (
    <Card>
      <CardHeader title="Do'kon rekvizitlari" />
      <CardBody>
        {query.isError ? (
          <ErrorBlock message="Rekvizitlarni yuklab bo'lmadi." onRetry={() => query.refetch()} />
        ) : query.isLoading ? (
          <LoadingBlock />
        ) : (
          <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
            <p className="t-small muted">Bu ma'lumotlar har bir chekda chiqadi.</p>
            <Field label="STIR / PINFL" htmlFor="req-inn" error={errors.inn?.message} hint="STIR — 9 ta, PINFL — 14 ta raqam">
              <Input id="req-inn" inputMode="numeric" disabled={!canEdit} invalid={!!errors.inn} {...form.register('inn')} />
            </Field>
            <Field label="Rasmiy nomi" htmlFor="req-legal-name" error={errors.legal_name?.message}>
              <Input id="req-legal-name" disabled={!canEdit} invalid={!!errors.legal_name} {...form.register('legal_name')} />
            </Field>
            <Field label="Manzil" htmlFor="req-address" error={errors.address?.message}>
              <Input id="req-address" disabled={!canEdit} invalid={!!errors.address} {...form.register('address')} />
            </Field>
            <Field label="Telefon" htmlFor="req-phone" error={errors.phone?.message}>
              <Input id="req-phone" type="tel" disabled={!canEdit} invalid={!!errors.phone} {...form.register('phone')} />
            </Field>
            {canEdit ? (
              <Button type="submit" variant="primary" loading={update.isPending}>
                Rekvizitlarni saqlash
              </Button>
            ) : null}
          </form>
        )}
      </CardBody>
    </Card>
  );
}
