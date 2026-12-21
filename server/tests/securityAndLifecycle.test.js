/* global describe, test, expect, jest */
const { Buffer } = require('buffer');
const { protect, authorize } = require('../src/middleware/authMiddleware');
const authController = require('../src/controllers/authController');
const gatePassValidation = require('../src/validations/gatePass.validation');
const gatePassController = require('../src/controllers/gatePassController');
const { getIsoWeekKey, buildCsvBuffer, buildXlsxBuffer } = require('../src/utils/exportBuilder');

const { _helpers } = gatePassController;

const makeRes = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.setHeader = jest.fn().mockReturnValue(res);
  res.send = jest.fn().mockReturnValue(res);
  return res;
};

describe('Smart Warden — RBAC, Security, QR & Export Verification', () => {
  describe('Authentication Middleware (protect)', () => {
    test('rejects requests without Bearer token with 401', async () => {
      const req = { headers: {} };
      const res = makeRes();
      const next = jest.fn();

      await protect(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    test('rejects malformed or invalid JWT with 401', async () => {
      const req = { headers: { authorization: 'Bearer invalid.jwt.token' } };
      const res = makeRes();
      const next = jest.fn();

      await protect(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('Role-Based Access Control (authorize middleware)', () => {
    test('allows permitted roles and blocks unauthorized roles with 403', () => {
      const guard = authorize('MENTOR', 'HOD', 'WARDEN');
      const allRoles = ['STUDENT', 'MENTOR', 'HOD', 'WARDEN', 'SECURITY', 'ADMIN'];

      allRoles.forEach((role) => {
        const req = { user: { userId: 'u1', role } };
        const res = makeRes();
        const next = jest.fn();
        guard(req, res, next);

        if (['MENTOR', 'HOD', 'WARDEN'].includes(role)) {
          expect(next).toHaveBeenCalledTimes(1);
          expect(res.status).not.toHaveBeenCalled();
        } else {
          expect(next).not.toHaveBeenCalled();
          expect(res.status).toHaveBeenCalledWith(403);
        }
      });
    });

    test('restricts admin-only actions (archiveOldPasses) to ADMIN', () => {
      const adminOnly = authorize('ADMIN');
      ['STUDENT', 'MENTOR', 'HOD', 'WARDEN', 'SECURITY'].forEach((role) => {
        const res = makeRes();
        const next = jest.fn();
        adminOnly({ user: { userId: 'u1', role } }, res, next);
        expect(res.status).toHaveBeenCalledWith(403);
        expect(next).not.toHaveBeenCalled();
      });
    });
  });

  describe('Single-College Account Creation Hierarchy & Lockout', () => {
    test('authController.register blocks public self-registration with 403', async () => {
      const req = { body: { email: 'attacker@kit.edu', role: 'ADMIN' }, ip: '127.0.0.1' };
      const res = makeRes();
      await authController.register(req, res);
      expect(res.status).toHaveBeenCalledWith(403);
    });

    test('enforces strict creation hierarchy: ADMIN->HOD/WARDEN/SECURITY, HOD->MENTOR, MENTOR->STUDENT', async () => {
      expect(authController._hierarchy).toEqual({
        ADMIN: ['HOD', 'WARDEN', 'SECURITY'],
        HOD: ['MENTOR'],
        MENTOR: ['STUDENT'],
      });

      const forbiddenCases = [
        ['ADMIN', 'STUDENT'],
        ['ADMIN', 'MENTOR'],
        ['HOD', 'STUDENT'],
        ['HOD', 'WARDEN'],
        ['MENTOR', 'HOD'],
        ['MENTOR', 'MENTOR'],
        ['STUDENT', 'STUDENT'],
        ['WARDEN', 'STUDENT'],
        ['SECURITY', 'STUDENT'],
      ];

      for (const [creatorRole, targetRole] of forbiddenCases) {
        const req = {
          user: { userId: 'u1', role: creatorRole, department: 'CSE' },
          body: { name: 'Test User', email: 'test@kit.edu', password: 'password123', role: targetRole },
          ip: '127.0.0.1',
        };
        const res = makeRes();
        await authController.createManagedAccount(req, res);
        expect(res.status).toHaveBeenCalledWith(403);
      }
    });
  });

  describe('Input Validation Rules (Zod)', () => {
    test('rejects outpass creation when expected return time <= out time', () => {
      const result = gatePassValidation.createGatePass.safeParse({
        body: {
          reason: 'Family function at hometown',
          out_date: '2026-12-20T10:00:00.000Z',
          return_date: '2026-12-20T09:00:00.000Z',
        },
      });
      expect(result.success).toBe(false);
    });

    test('accepts valid outpass timings and rejects invalid timing updates', () => {
      const ok = gatePassValidation.createGatePass.safeParse({
        body: {
          reason: 'Weekend home visit',
          out_date: '2026-12-20T08:00:00.000Z',
          return_date: '2026-12-21T18:00:00.000Z',
        },
      });
      expect(ok.success).toBe(true);

      const badTiming = gatePassValidation.updateTimings.safeParse({
        body: {
          out_date: '2026-12-20T18:00:00.000Z',
          return_date: '2026-12-20T12:00:00.000Z',
        },
      });
      expect(badTiming.success).toBe(false);
    });

    test('requires rejection_reason when status is REJECTED and supports full lifecycle enums', () => {
      const missing = gatePassValidation.updateGatePassStatus.safeParse({
        body: { status: 'REJECTED' },
      });
      expect(missing.success).toBe(false);

      ['PENDING_MENTOR', 'PENDING_HOD', 'PENDING_WARDEN', 'APPROVED', 'EXITED', 'RETURNED', 'EXPIRED', 'OVERDUE'].forEach(
        (status) => {
          const parsed = gatePassValidation.updateGatePassStatus.safeParse({ body: { status } });
          expect(parsed.success).toBe(true);
        }
      );

      const validReject = gatePassValidation.updateGatePassStatus.safeParse({
        body: { status: 'REJECTED', rejection_reason: 'Exams scheduled tomorrow' },
      });
      expect(validReject.success).toBe(true);
    });
  });

  describe('QR Cryptographic Signing & Tamper Detection', () => {
    test('verifies valid HMAC signature and rejects tampered passId or token', () => {
      const passId = 'pass-1234-abcd';
      const signed = _helpers.signQrToken(passId, 'deadbeefcafebabe');

      expect(_helpers.verifyQrSignature(passId, signed)).toBe(true);
      expect(_helpers.verifyQrSignature('other-pass-id', signed)).toBe(false);
      expect(_helpers.verifyQrSignature(passId, `${signed}x`)).toBe(false);
      expect(_helpers.verifyQrSignature(passId, 'unsigned-token')).toBe(false);
    });
  });

  describe('IDOR & Organizational Scope Isolation', () => {
    const sampleRow = {
      id: 'gp-1',
      student_id: 'stu-1',
      mentor_id: 'men-1',
      department: 'Computer Science',
      hostel_block: 'A Block',
      status: 'APPROVED',
      reason: 'Medical checkup',
      document_url: '/uploads/doc.pdf',
      rejection_reason: null,
      qr_token: 'secret.sig',
      student_name: 'Arjun Kumar',
      student_email: 'arjun@college.edu',
      phone_number: '9840012345',
      emergency_contact: '9840054321',
    };

    test('enforces strict role boundaries via isPassInScope', () => {
      expect(_helpers.isPassInScope({ role: 'STUDENT', userId: 'stu-1' }, sampleRow)).toBe(true);
      expect(_helpers.isPassInScope({ role: 'STUDENT', userId: 'stu-2' }, sampleRow)).toBe(false);

      expect(_helpers.isPassInScope({ role: 'MENTOR', userId: 'men-1', department: 'Computer Science' }, sampleRow)).toBe(true);
      expect(_helpers.isPassInScope({ role: 'MENTOR', userId: 'men-2', department: 'Computer Science' }, sampleRow)).toBe(false);

      expect(_helpers.isPassInScope({ role: 'HOD', userId: 'hod-1', department: 'Computer Science' }, sampleRow)).toBe(true);
      expect(_helpers.isPassInScope({ role: 'HOD', userId: 'hod-2', department: 'Mechanical' }, sampleRow)).toBe(false);

      expect(_helpers.isPassInScope({ role: 'WARDEN', userId: 'war-1', hostel_block: 'A Block' }, sampleRow)).toBe(true);
      expect(_helpers.isPassInScope({ role: 'WARDEN', userId: 'war-2', hostel_block: 'B Block' }, sampleRow)).toBe(false);
      expect(_helpers.isPassInScope({ role: 'WARDEN', userId: 'chief', hostel_block: null }, sampleRow)).toBe(true);

      expect(_helpers.isPassInScope({ role: 'SECURITY', userId: 'sec-1' }, sampleRow)).toBe(true);
      expect(_helpers.isPassInScope({ role: 'SECURITY', userId: 'sec-1' }, { ...sampleRow, status: 'PENDING_MENTOR' })).toBe(false);

      expect(_helpers.isPassInScope({ role: 'ADMIN', userId: 'adm-1' }, sampleRow)).toBe(true);
    });

    test('minimizes sensitive data for SECURITY and protects qr_token', () => {
      const secView = _helpers.formatGatePassRow(sampleRow, 'SECURITY');
      expect(secView.reason).toBeUndefined();
      expect(secView.qr_token).toBeUndefined();
      expect(secView.student.email).toBeUndefined();
      expect(secView.student.phone_number).toBeUndefined();
      expect(secView.student.name).toBe('Arjun Kumar');

      const wardenView = _helpers.formatGatePassRow(sampleRow, 'WARDEN');
      expect(wardenView.qr_token).toBeUndefined();
      expect(wardenView.reason).toBe('Medical checkup');

      const stuView = _helpers.formatGatePassRow(sampleRow, 'STUDENT');
      expect(stuView.qr_token).toBe('secret.sig');
      expect(stuView.reason).toBe('Medical checkup');
    });
  });

  describe('Weekly Key & CSV / XLSX Export Generation', () => {
    test('computes ISO week key and generates valid CSV and XLSX buffers', () => {
      expect(getIsoWeekKey('2026-12-18T10:00:00.000Z')).toBe('2026-W51');

      const metadata = [['Report', 'Smart Warden Test'], ['Scope', 'WARDEN']];
      const headers = ['ID', 'Student', 'Status'];
      const rows = [['gp-1', 'Arjun, Kumar', 'APPROVED']];

      const csv = buildCsvBuffer(metadata, headers, rows).toString('utf8');
      expect(csv.startsWith('\uFEFF')).toBe(true);
      expect(csv).toContain('"Arjun, Kumar"');
      expect(csv).toContain('Smart Warden Test');

      const xlsx = buildXlsxBuffer(metadata, headers, rows);
      expect(xlsx.slice(0, 2).toString('utf8')).toBe('PK');
      expect(xlsx.includes(Buffer.from('xl/worksheets/sheet1.xml'))).toBe(true);
    });
  });
});
