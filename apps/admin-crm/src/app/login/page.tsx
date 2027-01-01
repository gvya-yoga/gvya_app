'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import {
  Banner,
  Button,
  InputField,
  LoadingState,
  controlClassName,
} from '@/components/ui/primitives';

function LoginForm() {
  const { status, errorMessage, signIn } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const nextPath = params.get('next');
  const safeNext =
    nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')
      ? nextPath
      : '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'authenticated') {
      router.replace(safeNext);
    }
  }, [status, router, safeNext]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!email.trim() || !password) {
      setLocalError('Enter your administrator email and password.');
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message.replace(/^Firebase:\s*/i, '')
          : 'Unable to sign in. Verify your credentials.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF6F0] p-6">
        <div className="w-full max-w-sm">
          <LoadingState label="Checking existing session..." />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF6F0] px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-[#E8DFD3] bg-white p-8 shadow-[0_2px_10px_rgba(31,26,23,0.05)]">
        <div className="mb-7 border-b border-[#ECE4D9] pb-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8C2D19]">
            Guinness Vijay Yoga Academy
          </p>
          <h1 className="font-editorial mt-1.5 text-3xl font-bold text-[#1F1A17]">
            Admin CRM Sign In
          </h1>
          <p className="mt-1.5 text-sm text-[#6B6259]">
            Sign in with your authorized academy account. Role permissions are verified by the backend.
          </p>
        </div>

        {(localError || errorMessage) && (
          <Banner tone="error" message={localError || errorMessage || ''} />
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <InputField label="Email Address">
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@gvya.example"
              className={controlClassName}
            />
          </InputField>

          <InputField label="Password">
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={controlClassName}
            />
          </InputField>

          <Button type="submit" loading={submitting} className="mt-2 w-full py-2.5">
            Sign In
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-[#8D847A]">
          Access is restricted to verified ADMIN and INSTRUCTOR accounts.
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#FAF6F0] p-6">
          <LoadingState label="Loading sign in..." />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
