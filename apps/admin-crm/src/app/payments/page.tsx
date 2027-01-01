'use client';

import { CreditCard } from 'lucide-react';
import { CrmShell } from '@/components/layout/CrmShell';
import { PageHeader, StatusBadge, SurfaceCard } from '@/components/ui/primitives';

export default function PaymentsDeferredPage() {
  return (
    <CrmShell adminOnly>
      <PageHeader
        eyebrow="Deferred Module"
        title="Payments & Refunds"
        description="Razorpay integration (Phase 6) has not yet been implemented."
        actions={<StatusBadge tone="warning">Unavailable — Deferred</StatusBadge>}
      />

      <SurfaceCard className="p-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#F4E4DD] text-[#8C2D19]">
          <CreditCard className="h-6 w-6" />
        </div>
        <h2 className="font-editorial mt-4 text-2xl font-bold text-[#1F1A17]">
          Payment Operations Deferred
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-[#6B6259]">
          Per GVYA governance, Razorpay checkout, payment records, webhook settlement,
          and refund operations remain intentionally disabled until the payment backend
          is implemented and verified against real signed Razorpay webhooks. No mock
          transactions or fabricated balances are displayed here.
        </p>
      </SurfaceCard>
    </CrmShell>
  );
}
