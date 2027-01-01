'use client';

import type { ReactNode } from 'react';
import { Loader2, AlertCircle, Inbox, X } from 'lucide-react';

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className = '',
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`mb-7 flex flex-col gap-4 border-b border-[#ECE4D9] pb-5 sm:flex-row sm:items-end sm:justify-between ${className}`}
    >
      <div className="space-y-1">
        {eyebrow && (
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8C2D19]">
            {eyebrow}
          </p>
        )}
        <h1 className="font-editorial text-[28px] font-bold leading-tight tracking-[-0.02em] text-[#1F1A17] sm:text-[32px]">
          {title}
        </h1>
        {description && (
          <p className="max-w-2xl text-sm text-[#6B6259]">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

export function SurfaceCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-lg border border-[#E8DFD3] bg-white shadow-[0_1px_2px_rgba(31,26,23,0.04)] ${className}`}
    >
      {children}
    </div>
  );
}

export type BadgeTone = 'default' | 'success' | 'warning' | 'danger' | 'info' | 'terracotta';

const BADGE_STYLES: Record<BadgeTone, string> = {
  default: 'bg-[#F5EFE6] text-[#6B6259] border-[#E8DFD3]',
  success: 'bg-[#EFF3ED] text-[#496342] border-[#CEDAC9]',
  warning: 'bg-[#FBF3E4] text-[#8A5A12] border-[#EBD6AE]',
  danger: 'bg-[#FBECEB] text-[#9B2222] border-[#EBC6C6]',
  info: 'bg-[#EEF2F7] text-[#2B4C7E] border-[#CBD6E6]',
  terracotta: 'bg-[#F4E4DD] text-[#722312] border-[#E6C9BC]',
};

export function StatusBadge({
  children,
  tone = 'default',
}: {
  children: ReactNode;
  tone?: BadgeTone;
}) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded border px-2 py-0.5 text-[11px] font-semibold tracking-[0.02em] ${BADGE_STYLES[tone]}`}
    >
      {children}
    </span>
  );
}

export function toneForStatus(status: string): BadgeTone {
  switch (status.toUpperCase()) {
    case 'ACTIVE':
    case 'PUBLISHED':
    case 'CONFIRMED':
    case 'ATTENDED':
    case 'PRESENT':
    case 'READY':
    case 'OPEN':
      return 'success';
    case 'DRAFT':
    case 'SCHEDULED':
    case 'PENDING':
    case 'PENDING_PAYMENT':
    case 'PROCESSING':
    case 'LATE':
    case 'EXCUSED':
    case 'QUEUED':
      return 'warning';
    case 'SUSPENDED':
    case 'CANCELLED':
    case 'CANCELLED_BY_CUSTOMER':
    case 'CANCELLED_BY_ACADEMY':
    case 'ABSENT':
    case 'NO_SHOW':
    case 'FAILED':
    case 'EXPIRED':
    case 'DELETED':
      return 'danger';
    case 'ONLINE':
      return 'info';
    case 'ADMIN':
    case 'INSTRUCTOR':
    case 'OFFLINE':
      return 'terracotta';
    default:
      return 'default';
  }
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  children,
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
  loading?: boolean;
}) {
  const variants = {
    primary:
      'bg-[#8C2D19] text-white border-[#8C2D19] hover:bg-[#722312] disabled:bg-[#8C2D19]/50',
    secondary:
      'bg-[#F5EFE6] text-[#1F1A17] border-[#E8DFD3] hover:bg-[#EFE8DE]',
    outline:
      'bg-white text-[#1F1A17] border-[#D5C9B9] hover:bg-[#FAF6F0]',
    danger:
      'bg-[#A82020] text-white border-[#A82020] hover:bg-[#8A1A1A] disabled:bg-[#A82020]/50',
    ghost:
      'bg-transparent text-[#6B6259] border-transparent hover:bg-[#F5EFE6] hover:text-[#1F1A17]',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs gap-1.5',
    md: 'px-4 py-2 text-sm gap-2',
  };

  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={`inline-flex cursor-pointer items-center justify-center rounded-md border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
}

export function InputField({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#6B6259]">
        {label}
      </span>
      {children}
      {hint && !error && <span className="block text-xs text-[#8D847A]">{hint}</span>}
      {error && <span className="block text-xs text-[#A82020]">{error}</span>}
    </label>
  );
}

export const controlClassName =
  'w-full rounded-md border border-[#D5C9B9] bg-white px-3 py-2 text-sm text-[#1F1A17] placeholder:text-[#8D847A] focus:border-[#8C2D19] focus:outline-none focus:ring-2 focus:ring-[#8C2D19]/15';

export function LoadingState({ label = 'Loading academy data...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-[#E8DFD3] bg-white px-6 py-16 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-[#8C2D19]" />
      <p className="mt-3 text-sm text-[#6B6259]">{label}</p>
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-lg border border-[#EBC6C6] bg-[#FBECEB] px-6 py-8 text-center">
      <AlertCircle className="mx-auto h-6 w-6 text-[#A82020]" />
      <h3 className="mt-2.5 text-sm font-semibold text-[#722312]">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-xs text-[#6B6259]">{message}</p>
      {onRetry && (
        <div className="mt-4">
          <Button variant="outline" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-dashed border-[#D5C9B9] bg-[#F5EFE6]/60 px-6 py-14 text-center">
      <Inbox className="mx-auto h-7 w-7 text-[#8D847A]" />
      <h3 className="mt-3 text-sm font-semibold text-[#1F1A17]">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-xs text-[#6B6259]">{description}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function PaginationControls({
  page,
  limit,
  total,
  onPageChange,
}: {
  page: number;
  limit: number;
  total: number;
  onPageChange: (nextPage: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);

  return (
    <div className="flex items-center justify-between border-t border-[#ECE4D9] bg-[#FAF6F0]/60 px-4 py-3 text-xs text-[#6B6259]">
      <span>
        Showing <strong className="text-[#1F1A17]">{start}</strong>–
        <strong className="text-[#1F1A17]">{end}</strong> of{' '}
        <strong className="text-[#1F1A17]">{total}</strong>
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <span className="px-1">
          Page {page} of {totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1A17]/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`max-h-[90vh] w-full ${maxWidth} overflow-y-auto rounded-lg border border-[#E8DFD3] bg-white shadow-xl`}
      >
        <div className="flex items-start justify-between border-b border-[#ECE4D9] px-5 py-4">
          <div>
            <h2 className="font-editorial text-xl font-bold text-[#1F1A17]">{title}</h2>
            {description && (
              <p className="mt-1 text-xs text-[#6B6259]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded p-1 text-[#8D847A] hover:bg-[#F5EFE6] hover:text-[#1F1A17]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Banner({
  tone = 'info',
  message,
  onDismiss,
}: {
  tone?: 'success' | 'error' | 'warning' | 'info';
  message: string;
  onDismiss?: () => void;
}) {
  const styles = {
    success: 'border-[#CEDAC9] bg-[#EFF3ED] text-[#496342]',
    error: 'border-[#EBC6C6] bg-[#FBECEB] text-[#9B2222]',
    warning: 'border-[#EBD6AE] bg-[#FBF3E4] text-[#8A5A12]',
    info: 'border-[#E8DFD3] bg-[#F5EFE6] text-[#6B6259]',
  };
  return (
    <div
      className={`mb-4 flex items-start justify-between gap-3 rounded-md border px-4 py-3 text-sm ${styles[tone]}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <span>{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-current opacity-70 hover:opacity-100"
          aria-label="Dismiss notice"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
