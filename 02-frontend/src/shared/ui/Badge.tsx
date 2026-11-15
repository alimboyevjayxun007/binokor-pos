import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import {
  FISCAL_STATUS_BADGE, FISCAL_STATUS_LABEL,
  MOVEMENT_TYPE_BADGE, MOVEMENT_TYPE_LABEL,
  ORDER_STATUS_BADGE, ORDER_STATUS_LABEL,
  PAYMENT_STATUS_BADGE, PAYMENT_STATUS_LABEL,
  STOCK_LEVEL_BADGE, STOCK_LEVEL_LABEL,
  type FiscalStatus, type MovementType, type OrderStatus, type PaymentStatus, type StockLevel,
} from '@/shared/types/domain';

export function Badge({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn('badge', className)}>{children}</span>;
}

/* Domen holatlari uchun tayyor badge'lar — rang xaritasi bitta joyda (domain.ts) */

export const OrderStatusBadge = ({ value }: { value: OrderStatus }) => (
  <Badge className={ORDER_STATUS_BADGE[value]}>{ORDER_STATUS_LABEL[value]}</Badge>
);

export const PaymentStatusBadge = ({ value }: { value: PaymentStatus }) => (
  <Badge className={PAYMENT_STATUS_BADGE[value]}>{PAYMENT_STATUS_LABEL[value]}</Badge>
);

export const MovementTypeBadge = ({ value }: { value: MovementType }) => (
  <Badge className={MOVEMENT_TYPE_BADGE[value]}>{MOVEMENT_TYPE_LABEL[value]}</Badge>
);

export const StockLevelBadge = ({ value }: { value: StockLevel }) => (
  <Badge className={STOCK_LEVEL_BADGE[value]}>{STOCK_LEVEL_LABEL[value]}</Badge>
);

/** POS-05 (ACCEPTANCE.md, E-bo'lim) — fiskal (onlayn-NKM) holati. */
export const FiscalStatusBadge = ({ value }: { value: FiscalStatus }) => (
  <Badge className={FISCAL_STATUS_BADGE[value]}>{FISCAL_STATUS_LABEL[value]}</Badge>
);
