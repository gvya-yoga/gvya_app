import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AuthStatus } from '@/components/auth/AuthProvider';
import { CrmShell } from '@/components/layout/CrmShell';
import PaymentsDeferredPage from '@/app/payments/page';
import { PaginationControls, StatusBadge, toneForStatus } from '@/components/ui/primitives';

const mockUseAuth = vi.fn<
  () => {
    status: AuthStatus;
    profile: { id: string; fullName: string; email: string; role: string } | null;
    errorMessage: string | null;
    signIn: () => Promise<void>;
    signOut: () => Promise<void>;
    refreshProfile: () => Promise<void>;
  }
>();

vi.mock('@/components/auth/AuthProvider', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('CrmShell RBAC & UI primitives', () => {
  it('blocks INSTRUCTOR from adminOnly pages', () => {
    mockUseAuth.mockReturnValue({
      status: 'authenticated',
      profile: { id: 'i-1', fullName: 'Acharya Test', email: 'inst@gvya.test', role: 'INSTRUCTOR' },
      errorMessage: null,
      signIn: async () => undefined,
      signOut: async () => undefined,
      refreshProfile: async () => undefined,
    });

    render(
      <CrmShell adminOnly>
        <div>Secret Admin Data</div>
      </CrmShell>,
    );

    expect(screen.queryByText('Secret Admin Data')).not.toBeInTheDocument();
    expect(screen.getByText('Access Restricted')).toBeInTheDocument();
    expect(screen.getByText('Go to My Sessions')).toBeInTheDocument();
  });

  it('shows only instructor-scoped navigation links for INSTRUCTOR role', () => {
    mockUseAuth.mockReturnValue({
      status: 'authenticated',
      profile: { id: 'i-1', fullName: 'Acharya Test', email: 'inst@gvya.test', role: 'INSTRUCTOR' },
      errorMessage: null,
      signIn: async () => undefined,
      signOut: async () => undefined,
      refreshProfile: async () => undefined,
    });

    render(
      <CrmShell>
        <div>Instructor Content</div>
      </CrmShell>,
    );

    expect(screen.getByText('Instructor Content')).toBeInTheDocument();
    expect(screen.getByText('Sessions')).toBeInTheDocument();
    expect(screen.getByText('Attendance')).toBeInTheDocument();
    expect(screen.getByText('Live Classes')).toBeInTheDocument();
    expect(screen.queryByText('Customers')).not.toBeInTheDocument();
    expect(screen.queryByText('Settings')).not.toBeInTheDocument();
    expect(screen.queryByText('Payments')).not.toBeInTheDocument();
  });

  it('shows full navigation and honest deferred payments page for ADMIN role', () => {
    mockUseAuth.mockReturnValue({
      status: 'authenticated',
      profile: { id: 'a-1', fullName: 'Admin User', email: 'admin@gvya.test', role: 'ADMIN' },
      errorMessage: null,
      signIn: async () => undefined,
      signOut: async () => undefined,
      refreshProfile: async () => undefined,
    });

    render(<PaymentsDeferredPage />);

    expect(screen.getByText('Payment Operations Deferred')).toBeInTheDocument();
    expect(screen.getByText('Unavailable — Deferred')).toBeInTheDocument();
    expect(screen.getByText('Customers')).toBeInTheDocument();
    expect(screen.getByText('Memberships')).toBeInTheDocument();
    expect(screen.getByText('Announcements')).toBeInTheDocument();
    expect(screen.getByText('Settings')).toBeInTheDocument();
  });

  it('maps status tones and renders pagination bounds correctly', () => {
    expect(toneForStatus('ACTIVE')).toBe('success');
    expect(toneForStatus('LATE')).toBe('warning');
    expect(toneForStatus('CANCELLED_BY_ACADEMY')).toBe('danger');

    render(
      <div>
        <StatusBadge tone={toneForStatus('READY')}>READY</StatusBadge>
        <PaginationControls page={2} limit={20} total={45} onPageChange={() => undefined} />
      </div>,
    );

    expect(screen.getByText('READY')).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
  });

  it('redirects unauthenticated users via effect without render-phase side effects', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockUseAuth.mockReturnValue({
      status: 'unauthenticated',
      profile: null,
      errorMessage: null,
      signIn: async () => undefined,
      signOut: async () => undefined,
      refreshProfile: async () => undefined,
    });

    render(
      <CrmShell adminOnly>
        <div>Protected Dashboard</div>
      </CrmShell>,
    );

    expect(screen.getByText('Redirecting to sign in...')).toBeInTheDocument();
    expect(screen.queryByText('Protected Dashboard')).not.toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('shows Backend Unavailable retry view on service-error status', () => {
    const refreshProfile = vi.fn(async () => undefined);
    mockUseAuth.mockReturnValue({
      status: 'service-error',
      profile: null,
      errorMessage: 'API database offline',
      signIn: async () => undefined,
      signOut: async () => undefined,
      refreshProfile,
    });

    render(
      <CrmShell adminOnly>
        <div>Protected Dashboard</div>
      </CrmShell>,
    );

    expect(screen.getByText('Backend Unavailable')).toBeInTheDocument();
    expect(screen.getByText('API database offline')).toBeInTheDocument();
    screen.getByRole('button', { name: 'Retry Connection' }).click();
    expect(refreshProfile).toHaveBeenCalledTimes(1);
  });
});
