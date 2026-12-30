/* global describe, test, expect, jest */
const { Buffer } = require('buffer');
const { protect, authorize } = require('../src/middleware/authMiddleware');
const authController = require('../src/controllers/authController');
const adminController = require('../src/controllers/adminController');
const authValidation = require('../src/validations/auth.validation');
const adminValidation = require('../src/validations/admin.validation');
const { getJwtSecret } = require('../src/config/secrets');
const { createRateLimiter } = require('../src/middleware/rateLimit');
const db = require('../src/utils/db');
const notificationService = require('../src/utils/notificationService');
const gatePassValidation = require('../src/validations/gatePass.validation');
const gatePassController = require('../src/controllers/gatePassController');
const { getIsoWeekKey, buildCsvBuffer, buildXlsxBuffer } = require('../src/utils/exportBuilder');
const { parseTabularFile, normalizeDateOfBirth } = require('../src/utils/importParser');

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

      const dbSpy = jest.spyOn(db, 'execute').mockResolvedValue([{ affectedRows: 1 }]);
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
      dbSpy.mockRestore();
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
      parent_mobile_1: '9840054321',
      parent_mobile_2: '9840066666',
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

      const mentorView = _helpers.formatGatePassRow(sampleRow, 'MENTOR');
      expect(mentorView.student.parent_mobile_1).toBe('9840054321');
      expect(mentorView.student.parent_mobile_2).toBe('9840066666');

      const hodView = _helpers.formatGatePassRow(sampleRow, 'HOD');
      expect(hodView.student.parent_mobile_1).toBeUndefined();
      expect(hodView.student.parent_mobile_2).toBeUndefined();
      expect(wardenView.student.parent_mobile_1).toBeUndefined();
      expect(secView.student.parent_mobile_1).toBeUndefined();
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

  describe('Bulk Import CSV & XLSX Parser + DOB Normalization', () => {
    test('parses CSV and XLSX buffers and normalizes date of birth formats', () => {
      const csvBuf = Buffer.from(
        'Name,Email,Date of Birth,Mobile Number,Parent Mobile Number 1,Parent Mobile Number 2\r\n' +
          'Karthik Raja,karthik@kit.edu,14/08/2005,9840012345,9840054321,\r\n',
        'utf8'
      );
      const parsedCsv = parseTabularFile(csvBuf, 'students.csv');
      expect(parsedCsv.rows).toHaveLength(1);
      expect(parsedCsv.rows[0].name).toBe('Karthik Raja');
      expect(parsedCsv.rows[0].parent_mobile_number_1).toBe('9840054321');

      const xlsxBuf = buildXlsxBuffer(
        [],
        ['Name', 'Email', 'Date of Birth', 'Mobile Number', 'Parent Mobile Number 1'],
        [['Divya Sri', 'divya@kit.edu', '2005-05-10', '9840099999', '9840088888']]
      );
      const parsedXlsx = parseTabularFile(xlsxBuf, 'students.xlsx');
      expect(parsedXlsx.rows).toHaveLength(1);
      expect(parsedXlsx.rows[0].email).toBe('divya@kit.edu');

      expect(normalizeDateOfBirth('2005-08-14')).toBe('2005-08-14');
      expect(normalizeDateOfBirth('14/08/2005')).toBe('2005-08-14');
      expect(normalizeDateOfBirth('38578')).toBe('2005-08-14');
      expect(normalizeDateOfBirth('not-a-date')).toBeNull();
    });

    test('bulkImportAccounts performs partial-success processing for mixed valid/invalid/duplicate rows', async () => {
      const dbSpy = jest.spyOn(db, 'execute').mockImplementation(async (sql) => {
        if (sql.includes('SELECT LOWER(email)')) {
          return [[{ email: 'existing@kit.edu' }]];
        }
        return [{ affectedRows: 1 }];
      });

      const mixedCsv = Buffer.from(
        [
          'Name,Email,Date of Birth,Mobile Number,Parent Mobile Number 1,Parent Mobile Number 2',
          'Valid Student,valid1@kit.edu,2005-08-14,9840012345,9840054321,',
          'Duplicate In File,valid1@kit.edu,2005-08-14,9840012345,9840054321,',
          'Existing User,existing@kit.edu,2005-08-14,9840012345,9840054321,',
          'Missing Parent,noparent@kit.edu,2005-08-14,9840012345,,',
          'Bad Mobile,badmob@kit.edu,2005-08-14,12345,9840054321,',
          'Valid Two,valid2@kit.edu,15/06/2005,9840077777,9840088888,9840099999',
        ].join('\r\n'),
        'utf8'
      );

      const req = {
        user: { userId: 'mentor-1', role: 'MENTOR', department: 'Computer Science' },
        body: { role: 'STUDENT' },
        file: { buffer: mixedCsv, originalname: 'students.csv' },
        ip: '127.0.0.1',
      };
      const res = makeRes();

      await authController.bulkImportAccounts(req, res);
      dbSpy.mockRestore();

      expect(res.status).toHaveBeenCalledWith(200);
      const body = res.json.mock.calls[0][0];
      expect(body.total).toBe(6);
      expect(body.successCount).toBe(2);
      expect(body.failedCount).toBe(4);
      expect(body.succeeded.map((u) => u.email)).toEqual(['valid1@kit.edu', 'valid2@kit.edu']);
      expect(body.failedRecords[0].reason).toContain('Duplicate email in uploaded file');
      expect(body.failedRecords[1].reason).toContain('Email already exists in system');
      expect(body.failedRecords[2].reason).toContain('Parent Mobile Number 1 is mandatory');
      expect(body.failedRecords[3].reason).toContain('Valid Mobile Number');
    });
  });

  describe('Role-Based Notification Routing Isolation', () => {
    test('notifyUser emits only to target student room and never broadcasts globally', async () => {
      const dbSpy = jest.spyOn(db, 'execute').mockResolvedValue([{ affectedRows: 1 }]);
      const emit = jest.fn();
      const io = { to: jest.fn().mockReturnValue({ emit }) };

      await notificationService.notifyUser(io, 'student-123', 'Pass Approved', 'Your gate pass is approved');
      dbSpy.mockRestore();

      expect(io.to).toHaveBeenCalledTimes(1);
      expect(io.to).toHaveBeenCalledWith('student-123');
      expect(emit).toHaveBeenCalledWith(
        'notification',
        expect.objectContaining({ title: 'Pass Approved', message: 'Your gate pass is approved' })
      );
    });
  });

  describe('High-Severity Security Hardening Checks', () => {
    test('getJwtSecret fails fast in production when JWT_SECRET is missing', () => {
      const origEnv = process.env.NODE_ENV;
      const origSecret = process.env.JWT_SECRET;
      try {
        process.env.NODE_ENV = 'production';
        delete process.env.JWT_SECRET;
        expect(() => getJwtSecret()).toThrow(/JWT_SECRET/);

        process.env.JWT_SECRET = 'prod-strong-secret';
        expect(getJwtSecret()).toBe('prod-strong-secret');
      } finally {
        process.env.NODE_ENV = origEnv;
        if (origSecret !== undefined) process.env.JWT_SECRET = origSecret;
        else delete process.env.JWT_SECRET;
      }
    });

    test('rate limiter enforces max requests and returns 429 with Retry-After', () => {
      const limiter = createRateLimiter({ windowMs: 60000, max: 2, message: 'Too many requests' });
      const next = jest.fn();

      limiter({ ip: '10.0.0.1' }, makeRes(), next);
      limiter({ ip: '10.0.0.1' }, makeRes(), next);
      expect(next).toHaveBeenCalledTimes(2);

      const res3 = makeRes();
      limiter({ ip: '10.0.0.1' }, res3, next);
      expect(res3.status).toHaveBeenCalledWith(429);
      expect(res3.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
    });

    test('validates resetPassword, admin updateUser schemas, and blocks Admin self-demotion', async () => {
      expect(
        authValidation.resetPassword.safeParse({
          params: { token: 'short' },
          body: { newPassword: '123' },
        }).success
      ).toBe(false);

      expect(
        adminValidation.updateUser.safeParse({
          body: { role: 'SUPER_HACKER' },
        }).success
      ).toBe(false);

      const req = {
        params: { id: 'admin-1' },
        user: { userId: 'admin-1', role: 'ADMIN' },
        body: { role: 'STUDENT' },
      };
      const res = makeRes();
      await adminController.updateUser(req, res);
      expect(res.status).toHaveBeenCalledWith(403);
    });

    test('neutralizes CSV formula injection and rejects short/ambiguous QR prefix lookups', async () => {
      const csv = buildCsvBuffer([], ['Name', 'Reason'], [['=HYPERLINK("http://evil")', '+1+1']]).toString('utf8');
      expect(csv).toContain("'=HYPERLINK");
      expect(csv).toContain("'+1+1");

      const dbSpy = jest.spyOn(db, 'execute').mockImplementation(async (sql) => {
        if (sql.includes('UPDATE GatePass')) return [{ affectedRows: 0 }];
        return [[]];
      });
      const shortRes = makeRes();
      await gatePassController.verifyQr(
        { user: { userId: 'sec-1', role: 'SECURITY' }, body: { qr_payload: 'abc' }, ip: '127.0.0.1' },
        shortRes
      );
      dbSpy.mockRestore();
      expect(shortRes.status).toHaveBeenCalledWith(400);
    });
  });

  describe('Admin User Deletion', () => {
    test('blocks admin from deleting their own account (403)', async () => {
      const res = makeRes();
      await adminController.deleteUser(
        { params: { id: 'admin-1' }, user: { userId: 'admin-1', role: 'ADMIN' }, ip: '127.0.0.1' },
        res
      );
      expect(res.status).toHaveBeenCalledWith(403);
    });

    test('returns 404 when target user does not exist', async () => {
      const dbSpy = jest.spyOn(db, 'execute').mockResolvedValueOnce([[]]);
      const res = makeRes();
      await adminController.deleteUser(
        { params: { id: 'missing-user' }, user: { userId: 'admin-1', role: 'ADMIN' }, ip: '127.0.0.1' },
        res
      );
      dbSpy.mockRestore();
      expect(res.status).toHaveBeenCalledWith(404);
    });

    test('cleans up dependent records, deletes user, and logs USER_DELETED', async () => {
      const executedSql = [];
      const dbSpy = jest.spyOn(db, 'execute').mockImplementation(async (sql) => {
        executedSql.push(sql);
        if (sql.includes('SELECT id, name, email, role FROM User')) {
          return [[{ id: 'stu-99', name: 'Test Student', email: 'stu99@kit.edu', role: 'STUDENT' }]];
        }
        return [{ affectedRows: 1 }];
      });

      const res = makeRes();
      await adminController.deleteUser(
        { params: { id: 'stu-99' }, user: { userId: 'admin-1', role: 'ADMIN' }, ip: '127.0.0.1' },
        res
      );
      dbSpy.mockRestore();

      expect(res.json).toHaveBeenCalledWith({ message: 'User deleted successfully' });
      expect(executedSql.some((s) => s.includes('UPDATE User SET mentor_id = NULL'))).toBe(true);
      expect(executedSql.some((s) => s.includes('DELETE FROM Notification'))).toBe(true);
      expect(executedSql.some((s) => s.includes('DELETE FROM GatePass'))).toBe(true);
      expect(executedSql.some((s) => s.includes('DELETE FROM PasswordResetToken'))).toBe(true);
      expect(executedSql.some((s) => s.includes('DELETE FROM DeviceToken'))).toBe(true);
      expect(executedSql.some((s) => s.includes('DELETE FROM User WHERE id = ?'))).toBe(true);
      expect(executedSql.some((s) => s.includes('INSERT INTO AuditLog'))).toBe(true);
    });
  });

  describe('Department Scoping & Login Payload Completeness', () => {
    test('getManagedAccounts resolves HOD department from DB and never leaks other departments', async () => {
      const dbSpy = jest.spyOn(db, 'execute').mockImplementation(async (sql, params) => {
        if (sql.includes('SELECT department FROM User WHERE id = ?')) {
          return [[{ department: 'CSE' }]];
        }
        if (sql.includes("WHERE u.role IN ('MENTOR', 'STUDENT') AND u.department = ?")) {
          expect(params).toEqual(['CSE']);
          return [[{ id: 'stu-1', name: 'CSE Student', role: 'STUDENT', department: 'CSE' }]];
        }
        return [[]];
      });

      const res = makeRes();
      await authController.getManagedAccounts(
        { user: { userId: 'hod-1', role: 'HOD' } },
        res
      );
      dbSpy.mockRestore();

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        accounts: [{ id: 'stu-1', name: 'CSE Student', role: 'STUDENT', department: 'CSE' }],
      });
    });

    test('getManagedAccounts returns empty array when HOD has no department assigned', async () => {
      const dbSpy = jest.spyOn(db, 'execute').mockResolvedValueOnce([[{ department: null }]]);
      const res = makeRes();
      await authController.getManagedAccounts(
        { user: { userId: 'hod-unassigned', role: 'HOD' } },
        res
      );
      dbSpy.mockRestore();

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ accounts: [] });
    });
  });
});
