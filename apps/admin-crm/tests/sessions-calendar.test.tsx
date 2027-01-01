import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SessionsPage from '@/app/sessions/page';

const mockApiRequest = vi.fn();

vi.mock('@/lib/api-client', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  configureApiAuth: vi.fn(),
}));

vi.mock('@/components/auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    profile: { id: 'admin-1', fullName: 'Admin User', email: 'admin@gvya.test', role: 'ADMIN' },
    errorMessage: null,
    signIn: async () => undefined,
    signOut: async () => undefined,
    refreshProfile: async () => undefined,
  }),
}));

const sampleTemplate = {
  id: 'tpl-1',
  title: 'Morning Hatha',
  description: 'Gentle alignment practice',
  category: 'Hatha Yoga',
  level: 'BEGINNER',
  defaultMode: 'ONLINE',
  defaultDurationMinutes: 75,
  defaultCapacity: 18,
  isActive: true,
  _count: { sessions: 2 },
};

const now = new Date();
const sampleSession = {
  id: 'ses-1',
  templateId: 'tpl-1',
  templateTitle: 'Morning Hatha',
  title: 'Morning Hatha Special',
  description: 'Gentle alignment practice',
  category: 'Hatha Yoga',
  level: 'BEGINNER',
  mode: 'ONLINE',
  locationLabel: null,
  instructor: { id: 'inst-1', fullName: 'Acharya Vijay' },
  startsAtUtc: new Date(now.getFullYear(), now.getMonth(), 15, 9, 0).toISOString(),
  endsAtUtc: new Date(now.getFullYear(), now.getMonth(), 15, 10, 15).toISOString(),
  capacity: 18,
  bookedCount: 4,
  remainingCapacity: 14,
  status: 'PUBLISHED',
};

describe('Phase 8.2 Sessions Calendar & Template Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiRequest.mockImplementation(async (path: string, opts?: { method?: string }) => {
      const method = opts?.method ?? 'GET';
      if (path === '/admin/classes/sessions' && method === 'GET') {
        return { items: [sampleSession], pagination: { page: 1, limit: 100, total: 1 } };
      }
      if (path === '/admin/classes/templates' && method === 'GET') {
        return [sampleTemplate];
      }
      if (path === '/admin/classes/templates/tpl-1' && method === 'GET') {
        return sampleTemplate;
      }
      if (path === '/admin/instructors' && method === 'GET') {
        return {
          items: [{ userId: 'inst-1', user: { id: 'inst-1', fullName: 'Acharya Vijay' }, isActive: true }],
          eligibleUsers: [],
        };
      }
      if (path === '/admin/classes/sessions/ses-1/impact' && method === 'GET') {
        return { sessionId: 'ses-1', title: 'Morning Hatha Special', status: 'PUBLISHED', capacity: 18, activeBookingsCount: 4, affectedBookings: [] };
      }
      if (path === '/admin/classes/sessions' && method === 'POST') {
        return { id: 'ses-new-1' };
      }
      if (path === '/admin/classes/templates' && method === 'POST') {
        return { ...sampleTemplate, id: 'tpl-new-1' };
      }
      return {};
    });
  });

  it('opens in Month view by default with weekday labels MON-SUN and navigates months', async () => {
    render(<SessionsPage />);
    await waitFor(() => expect(screen.getByText('MON')).toBeInTheDocument());
    expect(screen.getByText('SUN')).toBeInTheDocument();

    const currentMonthLabel = now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    expect(screen.getByText(currentMonthLabel)).toBeInTheDocument();

    const nextDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const nextMonthLabel = nextDate.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

    fireEvent.click(screen.getByLabelText('Next month'));
    expect(screen.getByText(nextMonthLabel)).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Previous month'));
    expect(screen.getByText(currentMonthLabel)).toBeInTheDocument();
  });

  it('opens Edit modal when clicking an existing session chip and Schedule modal when clicking a date cell', async () => {
    render(<SessionsPage />);
    await waitFor(() => expect(screen.getByText('Morning Hatha Special')).toBeInTheDocument());

    // Clicking existing session opens Edit Class Session
    fireEvent.click(screen.getByText('Morning Hatha Special'));
    await waitFor(() => expect(screen.getByText('Edit Class Session')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Close'));

    // Clicking a date cell opens Schedule Session with that date preselected
    const targetKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-20`;
    const cell = document.querySelector(`[data-date="${targetKey}"]`);
    expect(cell).not.toBeNull();
    fireEvent.click(cell!);

    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Schedule Session' })).toBeInTheDocument());
    expect(screen.getByText(/Scheduling for/i).textContent).toContain('20');
  });

  it('autofills fields from selected template without modifying the original template', async () => {
    render(<SessionsPage />);
    await waitFor(() => expect(screen.getByText('Morning Hatha Special')).toBeInTheDocument());

    const targetKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-21`;
    fireEvent.click(document.querySelector(`[data-date="${targetKey}"]`)!);
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Schedule Session' })).toBeInTheDocument());

    const templateSelect = screen.getByDisplayValue('— Custom session (no template) —');
    fireEvent.change(templateSelect, { target: { value: 'tpl-1' } });

    await waitFor(() => expect(screen.getByDisplayValue('Morning Hatha')).toBeInTheDocument());
    expect(screen.getByDisplayValue('Gentle alignment practice')).toBeInTheDocument();
    expect(screen.getByDisplayValue('18')).toBeInTheDocument();
    expect(screen.getByText(/without changing the template/i)).toBeInTheDocument();

    // Edit autofilled title for this session only
    fireEvent.change(screen.getByDisplayValue('Morning Hatha'), {
      target: { value: 'Morning Hatha — Guest Edition' },
    });
    const dialog = screen.getByRole('dialog', { name: 'Schedule Session' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Schedule Session' }));

    await waitFor(() =>
      expect(mockApiRequest).toHaveBeenCalledWith(
        '/admin/classes/sessions',
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({
            templateId: 'tpl-1',
            title: 'Morning Hatha — Guest Edition',
          }),
        }),
      ),
    );
    // Original template was NEVER patched
    expect(mockApiRequest).not.toHaveBeenCalledWith(
      '/admin/classes/templates/tpl-1',
      expect.objectContaining({ method: 'PATCH' }),
    );
  });

  it('offers to save custom session details as a template AFTER saving, and handles decline safely', async () => {
    render(<SessionsPage />);
    await waitFor(() => expect(screen.getByText('Morning Hatha Special')).toBeInTheDocument());

    const targetKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-22`;
    fireEvent.click(document.querySelector(`[data-date="${targetKey}"]`)!);
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Schedule Session' })).toBeInTheDocument());

    fireEvent.change(screen.getByPlaceholderText('Morning Hatha Alignment'), {
      target: { value: 'Custom Sunset Yin' },
    });
    const dialog = screen.getByRole('dialog', { name: 'Schedule Session' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Schedule Session' }));

    await waitFor(() =>
      expect(screen.getByText('Save as Reusable Template?')).toBeInTheDocument(),
    );
    expect(screen.getByDisplayValue('Custom Sunset Yin')).toBeInTheDocument();

    // Decline saving template — session remains scheduled, no template POST sent
    fireEvent.click(screen.getByRole('button', { name: 'No, Skip' }));
    expect(screen.queryByText('Save as Reusable Template?')).not.toBeInTheDocument();
    expect(mockApiRequest).not.toHaveBeenCalledWith(
      '/admin/classes/templates',
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
