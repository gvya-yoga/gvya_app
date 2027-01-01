'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import {
  LayoutDashboard,
  Users,
  UserCog,
  CalendarDays,
  BookCheck,
  ClipboardCheck,
  Award,
  CreditCard,
  Megaphone,
  Video,
  Settings,
  LogOut,
  Menu,
  X,
  ShieldAlert,
  ScrollText,
} from 'lucide-react';
import { useAuth } from '@/components/auth/AuthProvider';
import { Button, LoadingState } from '@/components/ui/primitives';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: Array<'ADMIN' | 'INSTRUCTOR'>;
  section: 'core' | 'operations' | 'system';
  badge?: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/', icon: LayoutDashboard, roles: ['ADMIN'], section: 'core' },
  { label: 'Customers', href: '/customers', icon: Users, roles: ['ADMIN'], section: 'core' },
  { label: 'Instructors', href: '/instructors', icon: UserCog, roles: ['ADMIN'], section: 'core' },
  { label: 'Sessions', href: '/sessions', icon: CalendarDays, roles: ['ADMIN', 'INSTRUCTOR'], section: 'operations' },
  { label: 'Bookings', href: '/bookings', icon: BookCheck, roles: ['ADMIN'], section: 'operations' },
  { label: 'Attendance', href: '/attendance', icon: ClipboardCheck, roles: ['ADMIN', 'INSTRUCTOR'], section: 'operations' },
  { label: 'Memberships', href: '/memberships', icon: Award, roles: ['ADMIN'], section: 'operations' },
  { label: 'Live Classes', href: '/live-classes', icon: Video, roles: ['ADMIN', 'INSTRUCTOR'], section: 'operations' },
  { label: 'Announcements', href: '/announcements', icon: Megaphone, roles: ['ADMIN'], section: 'system' },
  { label: 'Payments', href: '/payments', icon: CreditCard, roles: ['ADMIN'], section: 'system', badge: 'Deferred' },
  { label: 'Audit Logs', href: '/audit-logs', icon: ScrollText, roles: ['ADMIN'], section: 'system' },
  { label: 'Settings', href: '/settings', icon: Settings, roles: ['ADMIN'], section: 'system' },
];

export function CrmShell({
  children,
  adminOnly = false,
}: {
  children: ReactNode;
  adminOnly?: boolean;
}) {
  const { status, profile, errorMessage, signOut, refreshProfile } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace(`/login?next=${encodeURIComponent(pathname || '/')}`);
    }
  }, [status, router, pathname]);

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF6F0] p-6">
        <div className="w-full max-w-sm">
          <LoadingState label="Verifying academy session..." />
        </div>
      </div>
    );
  }

  if (status === 'firebase-unconfigured') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF6F0] p-6">
        <div className="max-w-md rounded-lg border border-[#EBD6AE] bg-white p-8 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8C2D19]">
            Configuration Required
          </p>
          <h1 className="font-editorial mt-2 text-2xl font-bold text-[#1F1A17]">
            Firebase Web SDK Not Configured
          </h1>
          <p className="mt-2 text-sm text-[#6B6259]">
            Set <code>NEXT_PUBLIC_FIREBASE_API_KEY</code>,{' '}
            <code>NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN</code>, and{' '}
            <code>NEXT_PUBLIC_FIREBASE_PROJECT_ID</code> in{' '}
            <code>apps/admin-crm/.env.local</code> before signing in.
          </p>
        </div>
      </div>
    );
  }

  if (status === 'service-error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF6F0] p-6">
        <div className="max-w-md rounded-lg border border-[#EBC6C6] bg-white p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-[#A82020]" />
          <h1 className="font-editorial mt-4 text-2xl font-bold text-[#1F1A17]">
            Backend Unavailable
          </h1>
          <p className="mt-2 text-sm text-[#6B6259]">
            {errorMessage || 'Unable to reach the GVYA backend API. Ensure PostgreSQL and the API server are running.'}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Button variant="primary" onClick={() => void refreshProfile()}>
              Retry Connection
            </Button>
            <Button variant="outline" onClick={() => signOut()}>
              Sign Out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF6F0] p-6">
        <LoadingState label="Redirecting to sign in..." />
      </div>
    );
  }

  if (status === 'forbidden' || (adminOnly && profile?.role !== 'ADMIN')) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF6F0] p-6">
        <div className="max-w-md rounded-lg border border-[#EBC6C6] bg-white p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-[#A82020]" />
          <h1 className="font-editorial mt-4 text-2xl font-bold text-[#1F1A17]">
            Access Restricted
          </h1>
          <p className="mt-2 text-sm text-[#6B6259]">
            {adminOnly && profile?.role === 'INSTRUCTOR'
              ? 'This management section is restricted to ADMIN accounts. Use Sessions, Attendance, or Live Classes for your assigned schedule.'
              : errorMessage || 'Your account does not have permission to access this page.'}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            {profile?.role === 'INSTRUCTOR' && (
              <Link href="/sessions">
                <Button variant="primary">Go to My Sessions</Button>
              </Link>
            )}
            <Button variant="outline" onClick={() => signOut()}>
              Sign Out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const visibleItems = NAV_ITEMS.filter((item) =>
    profile ? item.roles.includes(profile.role as 'ADMIN' | 'INSTRUCTOR') : false,
  );

  const renderNavSection = (section: NavItem['section'], heading: string) => {
    const items = visibleItems.filter((i) => i.section === section);
    if (items.length === 0) return null;
    return (
      <div className="space-y-1">
        <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8D847A]">
          {heading}
        </p>
        {items.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === '/'
              ? pathname === '/'
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#F4E4DD] text-[#722312]'
                  : 'text-[#6B6259] hover:bg-[#EFE8DE]/70 hover:text-[#1F1A17]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`h-4 w-4 ${active ? 'text-[#8C2D19]' : 'text-[#8D847A]'}`}
                />
                {item.label}
              </span>
              {item.badge && (
                <span className="rounded bg-[#EFE8DE] px-1.5 py-0.5 text-[10px] font-semibold text-[#6B6259]">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#F5EFE6]">
      <div className="border-b border-[#E8DFD3] px-5 py-5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8C2D19]">
          GVYA Operations
        </p>
        <p className="font-editorial mt-0.5 text-xl font-bold text-[#1F1A17]">
          Academy CRM
        </p>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5" aria-label="Primary">
        {renderNavSection('core', 'Overview')}
        {renderNavSection('operations', 'Academy')}
        {renderNavSection('system', 'System')}
      </nav>

      <div className="border-t border-[#E8DFD3] p-4">
        <div className="mb-3">
          <p className="truncate text-sm font-semibold text-[#1F1A17]">
            {profile?.fullName}
          </p>
          <p className="truncate text-xs text-[#6B6259]">
            {profile?.email || profile?.role}
          </p>
          <span className="mt-1.5 inline-block rounded border border-[#E6C9BC] bg-[#F4E4DD] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#722312]">
            {profile?.role}
          </span>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start"
          onClick={async () => {
            await signOut();
            router.replace('/login');
          }}
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#FAF6F0]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-[#E8DFD3] lg:fixed lg:inset-y-0 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#1F1A17]/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] border-r border-[#E8DFD3] bg-[#F5EFE6]">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 rounded p-1 text-[#6B6259] hover:bg-[#EFE8DE]"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#E8DFD3] bg-[#FAF6F0]/95 px-4 backdrop-blur sm:px-8 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
            className="rounded-md border border-[#D5C9B9] bg-white p-1.5 text-[#1F1A17]"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="font-editorial text-lg font-bold text-[#1F1A17]">
            GVYA CRM
          </span>
          <span className="w-8" />
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
