import { ClassLevel, ClassMode, ClassSessionStatus, UserRole, UserStatus } from '@prisma/client';
import type { AuthenticatedUser } from '../src/common/decorators/current-user.decorator';
import { DomainErrorCode } from '../src/common/errors/domain-exception';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { AuditService } from '../src/modules/audit/audit.service';
import { ClassesService } from '../src/modules/classes/classes.service';

const admin: AuthenticatedUser = {
  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  externalAuthId: 'fb-admin',
  email: 'admin@example.invalid',
  fullName: 'Academy Admin',
  role: UserRole.ADMIN,
  status: UserStatus.ACTIVE,
};

describe('Phase 8.2 ClassesService — Templates & Custom Sessions', () => {
  it('rejects duplicate active template names with 409 CONFLICT', async () => {
    const tx = {
      classTemplate: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tpl-1', title: 'Morning Hatha' }),
        create: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    const svc = new ClassesService(prisma, { record: jest.fn() } as unknown as AuditService);

    await expect(
      svc.createTemplate(
        {
          title: 'morning hatha',
          defaultDurationMinutes: 60,
          defaultCapacity: 15,
        },
        admin,
      ),
    ).rejects.toMatchObject({ code: DomainErrorCode.CONFLICT });
    expect(tx.classTemplate.create).not.toHaveBeenCalled();
  });

  it('requires either templateId or custom title when scheduling a session', async () => {
    const prisma = {} as PrismaService;
    const svc = new ClassesService(prisma, { record: jest.fn() } as unknown as AuditService);

    await expect(
      svc.createSession(
        {
          instructorId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
          startsAtUtc: '2027-01-10T09:00:00Z',
          endsAtUtc: '2027-01-10T10:00:00Z',
          capacity: 15,
        },
        admin,
      ),
    ).rejects.toMatchObject({ code: DomainErrorCode.VALIDATION_ERROR });
  });

  it('creates a standalone custom session without requiring a template', async () => {
    const createdRow = {
      id: 'ses-custom-1',
      templateId: null,
      title: 'Special Solstice Flow',
      description: 'Custom evening class',
      category: 'Vinyasa',
      level: ClassLevel.INTERMEDIATE,
      instructorId: 'inst-1',
      mode: ClassMode.ONLINE,
      locationLabel: null,
      startsAtUtc: new Date('2027-01-15T12:00:00Z'),
      endsAtUtc: new Date('2027-01-15T13:15:00Z'),
      capacity: 20,
      status: ClassSessionStatus.DRAFT,
    };
    const tx = {
      user: { findUnique: jest.fn().mockResolvedValue({ id: 'inst-1', role: UserRole.INSTRUCTOR }) },
      classSession: { create: jest.fn().mockResolvedValue(createdRow) },
    };
    const prisma = {
      $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    const svc = new ClassesService(prisma, { record: jest.fn() } as unknown as AuditService);

    const res = await svc.createSession(
      {
        title: 'Special Solstice Flow',
        description: 'Custom evening class',
        category: 'Vinyasa',
        level: ClassLevel.INTERMEDIATE,
        instructorId: 'inst-1',
        mode: ClassMode.ONLINE,
        startsAtUtc: '2027-01-15T12:00:00Z',
        endsAtUtc: '2027-01-15T13:15:00Z',
        capacity: 20,
      },
      admin,
    );

    expect(res.templateId).toBeNull();
    expect(res.title).toBe('Special Solstice Flow');
  });

  it('snapshots template values into session overrides so template edits do not mutate sessions', async () => {
    const createMock = jest.fn(async ({ data }) => ({ id: 'ses-2', ...data }));
    const tx = {
      classTemplate: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tpl-1',
          title: 'Template Hatha',
          description: 'Original desc',
          category: 'Hatha',
          level: ClassLevel.BEGINNER,
          defaultMode: ClassMode.OFFLINE,
          defaultDurationMinutes: 60,
          defaultCapacity: 12,
        }),
      },
      user: { findUnique: jest.fn().mockResolvedValue({ id: 'inst-1', role: UserRole.INSTRUCTOR }) },
      classSession: { create: createMock },
    };
    const prisma = {
      $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    const svc = new ClassesService(prisma, { record: jest.fn() } as unknown as AuditService);

    await svc.createSession(
      {
        templateId: 'tpl-1',
        title: 'Holiday Hatha (Modified)',
        instructorId: 'inst-1',
        startsAtUtc: '2027-01-20T09:00:00Z',
        endsAtUtc: '2027-01-20T10:30:00Z',
        capacity: 25,
      },
      admin,
    );

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          templateId: 'tpl-1',
          title: 'Holiday Hatha (Modified)',
          description: 'Original desc',
          category: 'Hatha',
          level: ClassLevel.BEGINNER,
          capacity: 25,
        }),
      }),
    );
  });

  it('supports deactivating templates via isActive flag without touching sessions', async () => {
    const updateMock = jest.fn().mockResolvedValue({ id: 'tpl-1', isActive: false });
    const tx = {
      classTemplate: {
        findUnique: jest.fn().mockResolvedValue({ id: 'tpl-1', isActive: true }),
        update: updateMock,
      },
    };
    const auditRecord = jest.fn().mockResolvedValue({});
    const prisma = {
      $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    const svc = new ClassesService(prisma, { record: auditRecord } as unknown as AuditService);

    const res = await svc.updateTemplate('tpl-1', { isActive: false }, admin);
    expect(res.isActive).toBe(false);
    expect(auditRecord).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CLASS_TEMPLATE_DEACTIVATED' }),
      tx,
    );
  });
});
