const db = require('../utils/db');
const crypto = require('crypto');
const { Buffer } = require('buffer');
const { logAction } = require('../utils/auditLogger');
const {
  notifyUser,
  notifyRole,
  notifyDepartmentRole,
  notifyBlockRole,
} = require('../utils/notificationService');
const { getIsoWeekKey, buildCsvBuffer, buildXlsxBuffer } = require('../utils/exportBuilder');
const { getJwtSecret } = require('../config/secrets');

const QR_SECRET = getJwtSecret();

const formatMySqlDate = (value = new Date()) =>
  new Date(value).toISOString().slice(0, 19).replace('T', ' ');

const signQrToken = (passId, rawToken) => {
  const sig = crypto
    .createHmac('sha256', QR_SECRET)
    .update(`${passId}:${rawToken}`)
    .digest('hex')
    .slice(0, 16);
  return `${rawToken}.${sig}`;
};

const verifyQrSignature = (passId, storedToken) => {
  if (!storedToken || !storedToken.includes('.')) return false;
  const [rawToken, providedSig] = storedToken.split('.');
  if (!rawToken || !providedSig) return false;
  const expectedSig = crypto
    .createHmac('sha256', QR_SECRET)
    .update(`${passId}:${rawToken}`)
    .digest('hex')
    .slice(0, 16);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

let lastSyncAt = 0;
const SYNC_INTERVAL_MS = 30 * 1000;

const syncExpiredAndOverdue = async (force = false) => {
  const nowMs = Date.now();
  if (!force && nowMs - lastSyncAt < SYNC_INTERVAL_MS) return;
  lastSyncAt = nowMs;

  const now = formatMySqlDate(nowMs);
  await db.execute(
    `UPDATE GatePass
     SET status = 'EXPIRED', updated_at = ?
     WHERE status = 'APPROVED' AND exit_time IS NULL AND return_date < ?`,
    [now, now]
  );
  await db.execute(
    `UPDATE GatePass
     SET status = 'OVERDUE', updated_at = ?
     WHERE status = 'EXITED' AND entry_time IS NULL AND return_date < ?`,
    [now, now]
  );
};

const BASE_SELECT = `
  SELECT gp.*,
    u.name AS student_name,
    u.email AS student_email,
    u.department,
    u.hostel_block,
    u.profile_image,
    u.phone_number,
    u.emergency_contact,
    u.parent_mobile_1,
    u.parent_mobile_2,
    u.mentor_id,
    mentor.name AS mentor_approver_name,
    hod.name AS hod_approver_name,
    warden.name AS warden_approver_name,
    exit_off.name AS exit_officer_name,
    entry_off.name AS entry_officer_name
  FROM GatePass gp
  JOIN User u ON gp.student_id = u.id
  LEFT JOIN User mentor ON gp.mentor_approved_by = mentor.id
  LEFT JOIN User hod ON gp.hod_approved_by = hod.id
  LEFT JOIN User warden ON gp.warden_approved_by = warden.id
  LEFT JOIN User exit_off ON gp.exit_verified_by = exit_off.id
  LEFT JOIN User entry_off ON gp.entry_verified_by = entry_off.id
`;

const formatGatePassRow = (row, viewerRole = 'ADMIN') => {
  const {
    student_name,
    student_email,
    department,
    hostel_block,
    profile_image,
    phone_number,
    emergency_contact,
    parent_mobile_1,
    parent_mobile_2,
    mentor_id,
    mentor_approver_name,
    hod_approver_name,
    warden_approver_name,
    exit_officer_name,
    entry_officer_name,
    qr_token,
    reason,
    document_url,
    rejection_reason,
    ...passData
  } = row;

  const isSecurity = viewerRole === 'SECURITY';
  const canSeeQrToken = viewerRole === 'STUDENT' || viewerRole === 'ADMIN';
  const canSeeParentContact = viewerRole === 'MENTOR' || viewerRole === 'STUDENT' || viewerRole === 'ADMIN';

  return {
    ...passData,
    ...(isSecurity ? {} : { reason, document_url, rejection_reason }),
    ...(canSeeQrToken ? { qr_token } : {}),
    student: {
      name: student_name,
      department,
      hostel_block,
      profile_image,
      ...(isSecurity
        ? {}
        : {
            email: student_email,
            phone_number,
            emergency_contact,
            mentor_id: mentor_id || null,
            ...(canSeeParentContact
              ? {
                  parent_mobile_1: parent_mobile_1 || null,
                  parent_mobile_2: parent_mobile_2 || null,
                }
              : {}),
          }),
    },
    officers: {
      mentor: mentor_approver_name || null,
      hod: hod_approver_name || null,
      warden: warden_approver_name || null,
      exit_security: exit_officer_name || null,
      entry_security: entry_officer_name || null,
    },
  };
};

const isPassInScope = (user, row) => {
  const { role, userId, department, hostel_block } = user;
  if (role === 'ADMIN') return true;
  if (role === 'STUDENT') return row.student_id === userId;
  if (role === 'MENTOR') {
    if (row.mentor_id) return row.mentor_id === userId;
    return Boolean(department && row.department === department);
  }
  if (role === 'HOD') return Boolean(department && row.department === department);
  if (role === 'WARDEN') return !hostel_block || row.hostel_block === hostel_block;
  if (role === 'SECURITY') {
    return ['APPROVED', 'EXITED', 'OVERDUE', 'RETURNED', 'EXPIRED'].includes(row.status);
  }
  return false;
};

exports.createGatePass = async (req, res) => {
  try {
    const { reason, out_date, return_date } = req.body;
    const student_id = req.user.userId;
    const document_url = req.file ? req.file.path : null;
    const gatePassId = crypto.randomUUID();
    const now = formatMySqlDate();
    const outDateFormatted = formatMySqlDate(out_date);
    const returnDateFormatted = formatMySqlDate(return_date);
    const weekKey = getIsoWeekKey(out_date);

    await db.execute(
      `INSERT INTO GatePass (id, student_id, reason, document_url, status, out_date, return_date, week_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'PENDING_MENTOR', ?, ?, ?, ?, ?)`,
      [gatePassId, student_id, reason, document_url, outDateFormatted, returnDateFormatted, weekKey, now, now]
    );

    const [studentRows] = await db.execute('SELECT mentor_id, department FROM User WHERE id = ?', [student_id]);
    const assignedMentorId = studentRows[0]?.mentor_id;
    const studentDept = studentRows[0]?.department;

    const io = req.app.get('io');
    if (assignedMentorId) {
      await notifyUser(io, assignedMentorId, 'New Pass Request', 'A student assigned to you has submitted a gate pass request.');
    } else {
      await notifyDepartmentRole(io, 'MENTOR', studentDept, 'New Pass Request', 'A new gate pass request requires mentor review.');
    }

    await logAction({
      actionType: 'PASS_CREATED',
      description: `Outpass requested (Out: ${outDateFormatted}, Expected In: ${returnDateFormatted})`,
      userId: student_id,
      userRole: 'STUDENT',
      passId: gatePassId,
      ipAddress: req.ip || req.connection?.remoteAddress,
    });

    res.status(201).json({ message: 'Gate pass requested successfully', gatePassId });
  } catch (error) {
    console.error('Create gate pass error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

const buildFilteredQuery = async (user, queryParams = {}) => {
  const { role, userId } = user;
  const { period = '6months', week, startDate, endDate, status, search, includeArchived, includeActive } = queryParams;

  const conditions = [];
  const params = [];

  // Strict role-based ledger scoping
  if (role === 'STUDENT') {
    conditions.push('gp.student_id = ?');
    params.push(userId);
  } else if (role === 'MENTOR') {
    conditions.push(
      '(u.mentor_id = ? OR (u.mentor_id IS NULL AND u.department = (SELECT department FROM User WHERE id = ?)))'
    );
    params.push(userId, userId);
  } else if (role === 'HOD') {
    conditions.push('u.department = (SELECT department FROM User WHERE id = ?)');
    params.push(userId);
  } else if (role === 'WARDEN') {
    const [wardenRows] = await db.execute('SELECT hostel_block FROM User WHERE id = ?', [userId]);
    if (wardenRows[0]?.hostel_block) {
      conditions.push('u.hostel_block = ?');
      params.push(wardenRows[0].hostel_block);
    }
  } else if (role === 'SECURITY') {
    conditions.push("gp.status IN ('APPROVED', 'EXITED', 'OVERDUE', 'RETURNED', 'EXPIRED')");
  }

  // 6-month immediate retention window (Admin can optionally view archived)
  if (!(role === 'ADMIN' && includeArchived === 'true')) {
    conditions.push('gp.archived_at IS NULL');
    conditions.push('gp.created_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)');
  }

  // Weekly / Monthly / Custom range filtering
  if (week) {
    conditions.push('gp.week_key = ?');
    params.push(week);
  } else if (period === 'week') {
    if (includeActive === 'true') {
      conditions.push(
        "(gp.week_key = ? OR gp.status IN ('PENDING_MENTOR', 'PENDING_HOD', 'PENDING_WARDEN', 'APPROVED', 'EXITED', 'OVERDUE'))"
      );
    } else {
      conditions.push('gp.week_key = ?');
    }
    params.push(getIsoWeekKey(new Date()));
  } else if (period === 'month') {
    conditions.push('gp.created_at >= DATE_SUB(NOW(), INTERVAL 1 MONTH)');
  } else if (period === 'custom' && (startDate || endDate)) {
    if (startDate) {
      conditions.push('gp.out_date >= ?');
      params.push(formatMySqlDate(startDate));
    }
    if (endDate) {
      conditions.push('gp.out_date <= ?');
      params.push(formatMySqlDate(new Date(new Date(endDate).setHours(23, 59, 59, 999))));
    }
  }

  if (status && status !== 'ALL') {
    if (status === 'PENDING') {
      conditions.push("gp.status IN ('PENDING_MENTOR', 'PENDING_HOD', 'PENDING_WARDEN')");
    } else {
      conditions.push('gp.status = ?');
      params.push(status);
    }
  }

  if (search && search.trim()) {
    const like = `%${search.trim()}%`;
    conditions.push('(gp.id LIKE ? OR u.name LIKE ? OR u.department LIKE ? OR u.hostel_block LIKE ?)');
    params.push(like, like, like, like);
  }

  const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
  return { whereClause, params };
};

exports.getGatePasses = async (req, res) => {
  try {
    await syncExpiredAndOverdue();
    const { whereClause, params } = await buildFilteredQuery(req.user, req.query);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 1000, 1), 5000);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    const query = `${BASE_SELECT}${whereClause} ORDER BY gp.created_at DESC LIMIT ${limit} OFFSET ${offset}`;

    const [rows] = await db.execute(query, params);
    const gatePasses = rows.map((r) => formatGatePassRow(r, req.user.role));

    res.status(200).json({ gatePasses });
  } catch (error) {
    console.error('Get gate passes error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.exportGatePasses = async (req, res) => {
  try {
    await syncExpiredAndOverdue();
    const format = (req.query.format || 'csv').toLowerCase();
    if (!['csv', 'xlsx'].includes(format)) {
      return res.status(400).json({ message: 'Invalid export format. Use csv or xlsx.' });
    }

    const { whereClause, params } = await buildFilteredQuery(req.user, req.query);
    const query = `${BASE_SELECT}${whereClause} ORDER BY gp.created_at DESC LIMIT 5000`;
    const [rows] = await db.execute(query, params);
    const passes = rows.map((r) => formatGatePassRow(r, req.user.role));

    const [actorRows] = await db.execute('SELECT name, email FROM User WHERE id = ?', [req.user.userId]);
    const actor = actorRows[0] || {};

    const metadata = [
      ['Report', 'Smart Warden — Outpass Ledger Export'],
      ['Generated By', `${actor.name || req.user.userId} (${actor.email || ''})`],
      ['Role Scope', req.user.role],
      ['Period Filter', req.query.week || req.query.period || '6months'],
      ['Total Records', String(passes.length)],
      ['Generated At', new Date().toISOString()],
    ];

    const isSecurity = req.user.role === 'SECURITY';
    const headers = isSecurity
      ? [
          'Outpass ID',
          'Week',
          'Student Name',
          'Department',
          'Hostel Block',
          'Status',
          'Authorized Out Time',
          'Expected In Time',
          'Actual Exit Time',
          'Actual Return Time',
          'Exit Security Officer',
          'Entry Security Officer',
          'Created At',
        ]
      : [
          'Outpass ID',
          'Week',
          'Student Name',
          'Department',
          'Hostel Block',
          'Reason',
          'Status',
          'Authorized Out Time',
          'Expected In Time',
          'Actual Exit Time',
          'Actual Return Time',
          'Mentor Approver',
          'HOD Approver',
          'Warden Approver',
          'Exit Security Officer',
          'Entry Security Officer',
          'Rejection Reason',
          'Created At',
        ];

    const fmt = (d) => (d ? new Date(d).toISOString() : '');
    const dataRows = passes.map((p) =>
      isSecurity
        ? [
            p.id,
            p.week_key || getIsoWeekKey(p.out_date),
            p.student?.name || '',
            p.student?.department || '',
            p.student?.hostel_block || '',
            p.status,
            fmt(p.out_date),
            fmt(p.return_date),
            fmt(p.exit_time),
            fmt(p.entry_time),
            p.officers?.exit_security || '',
            p.officers?.entry_security || '',
            fmt(p.created_at),
          ]
        : [
            p.id,
            p.week_key || getIsoWeekKey(p.out_date),
            p.student?.name || '',
            p.student?.department || '',
            p.student?.hostel_block || '',
            p.reason || '',
            p.status,
            fmt(p.out_date),
            fmt(p.return_date),
            fmt(p.exit_time),
            fmt(p.entry_time),
            p.officers?.mentor || '',
            p.officers?.hod || '',
            p.officers?.warden || '',
            p.officers?.exit_security || '',
            p.officers?.entry_security || '',
            p.rejection_reason || '',
            fmt(p.created_at),
          ]
    );

    await logAction({
      actionType: 'DATA_EXPORTED',
      description: `Exported ${passes.length} outpass records as ${format.toUpperCase()} (Scope: ${req.user.role})`,
      userId: req.user.userId,
      userRole: req.user.role,
      ipAddress: req.ip || req.connection?.remoteAddress,
    });

    const dateStamp = new Date().toISOString().slice(0, 10);
    if (format === 'xlsx') {
      const buffer = buildXlsxBuffer(metadata, headers, dataRows);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="smart-warden-ledger-${dateStamp}.xlsx"`);
      return res.send(buffer);
    }

    const buffer = buildCsvBuffer(metadata, headers, dataRows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="smart-warden-ledger-${dateStamp}.csv"`);
    return res.send(buffer);
  } catch (error) {
    console.error('Export gate passes error:', error);
    res.status(500).json({ message: 'Server error during export' });
  }
};

exports.archiveOldPasses = async (req, res) => {
  try {
    const now = formatMySqlDate();
    const [result] = await db.execute(
      `UPDATE GatePass
       SET archived_at = ?
       WHERE archived_at IS NULL AND created_at < DATE_SUB(NOW(), INTERVAL 6 MONTH)`,
      [now]
    );

    await logAction({
      actionType: 'PASSES_ARCHIVED',
      description: `Archived ${result.affectedRows || 0} outpass records older than 6 months`,
      userId: req.user.userId,
      userRole: req.user.role,
      ipAddress: req.ip || req.connection?.remoteAddress,
    });

    res.status(200).json({
      message: `Archived ${result.affectedRows || 0} records older than 6 months`,
      archivedCount: result.affectedRows || 0,
    });
  } catch (error) {
    console.error('Archive old passes error:', error);
    res.status(500).json({ message: 'Server error archiving passes' });
  }
};

exports.verifyQr = async (req, res) => {
  try {
    await syncExpiredAndOverdue();
    const { qr_payload } = req.body;
    const { userId, role } = req.user;
    const ipAddress = req.ip || req.connection?.remoteAddress;

    let tokenCandidate = qr_payload.trim();
    let idCandidate = null;

    if (tokenCandidate.startsWith('{')) {
      try {
        const parsed = JSON.parse(tokenCandidate);
        tokenCandidate = parsed.token || parsed['Secure Token'] || '';
        idCandidate = parsed.id || parsed['Pass ID'] || null;
      } catch {
        return res.status(400).json({ valid: false, message: 'Malformed QR payload' });
      }
    }

    let rows = [];
    if (tokenCandidate) {
      const [byToken] = await db.execute(`${BASE_SELECT} WHERE gp.qr_token = ?`, [tokenCandidate]);
      rows = byToken;
    }

    if (rows.length === 0 && (idCandidate || tokenCandidate)) {
      const lookup = (idCandidate || tokenCandidate).trim();
      if (lookup.length < 8) {
        return res.status(400).json({
          valid: false,
          message: 'Please enter at least 8 characters of the Pass ID or scan the full QR code.',
        });
      }
      const [byId] = await db.execute(`${BASE_SELECT} WHERE gp.id = ? OR gp.id LIKE ?`, [
        lookup,
        `${lookup}%`,
      ]);
      if (byId.length > 1) {
        return res.status(400).json({
          valid: false,
          message: 'Ambiguous Pass ID prefix. Please enter the full Pass ID or scan the QR code.',
        });
      }
      rows = byId;
    }

    if (rows.length === 0) {
      await logAction({
        actionType: 'QR_VERIFY_FAILED',
        description: `Unrecognized QR/Pass lookup: ${qr_payload.slice(0, 64)}`,
        userId,
        userRole: role,
        ipAddress,
      });
      return res.status(404).json({ valid: false, message: 'Invalid or unrecognized outpass' });
    }

    const rawRow = rows[0];
    if (tokenCandidate && tokenCandidate.includes('.') && rawRow.qr_token === tokenCandidate) {
      if (!verifyQrSignature(rawRow.id, rawRow.qr_token)) {
        await logAction({
          actionType: 'QR_TAMPER_DETECTED',
          description: 'QR signature verification failed',
          userId,
          userRole: role,
          passId: rawRow.id,
          ipAddress,
        });
        return res.status(403).json({ valid: false, message: 'Tampered or invalid QR signature' });
      }
    }

    const pass = formatGatePassRow(rawRow, role);

    if (pass.status === 'RETURNED') {
      return res.status(409).json({
        valid: false,
        message: 'Pass already completed (student has already returned). QR reuse is prohibited.',
        pass,
      });
    }

    if (pass.status === 'EXPIRED') {
      return res.status(403).json({
        valid: false,
        message: 'Outpass has expired past its expected return time.',
        pass,
      });
    }

    if (
      pass.status === 'REJECTED' ||
      pass.status === 'PENDING_MENTOR' ||
      pass.status === 'PENDING_HOD' ||
      pass.status === 'PENDING_WARDEN'
    ) {
      return res.status(403).json({
        valid: false,
        message: `Outpass is not authorized for gate transit (Status: ${pass.status.replace('_', ' ')}).`,
        pass,
      });
    }

    await logAction({
      actionType: 'QR_VERIFIED',
      description: `QR verified by ${role} (Current status: ${pass.status})`,
      userId,
      userRole: role,
      passId: pass.id,
      ipAddress,
    });

    res.status(200).json({ valid: true, pass });
  } catch (error) {
    console.error('Verify QR error:', error);
    res.status(500).json({ valid: false, message: 'Server error' });
  }
};

exports.updateGatePassStatus = async (req, res) => {
  try {
    await syncExpiredAndOverdue(true);
    const { id } = req.params;
    const { status, rejection_reason } = req.body;
    const { role, userId } = req.user;
    const ipAddress = req.ip || req.connection?.remoteAddress;

    const [passes] = await db.execute(`${BASE_SELECT} WHERE gp.id = ?`, [id]);
    const gatePass = passes[0];

    if (!gatePass) {
      return res.status(404).json({ message: 'Gate pass not found' });
    }

    if (!isPassInScope(req.user, gatePass)) {
      await logAction({
        actionType: 'IDOR_BLOCKED',
        description: `Out-of-scope status update blocked for ${role}`,
        userId,
        userRole: role,
        passId: id,
        ipAddress,
      });
      return res.status(403).json({ message: 'Not authorized to act on outpasses outside your scope' });
    }

    const current = gatePass.status;

    // Strict role & state-machine transition validation
    const isValidTransition =
      (role === 'MENTOR' && current === 'PENDING_MENTOR' && (status === 'PENDING_HOD' || status === 'REJECTED')) ||
      (role === 'HOD' && current === 'PENDING_HOD' && (status === 'PENDING_WARDEN' || status === 'REJECTED')) ||
      (role === 'WARDEN' && current === 'PENDING_WARDEN' && (status === 'APPROVED' || status === 'REJECTED')) ||
      (role === 'SECURITY' && current === 'APPROVED' && status === 'EXITED') ||
      (role === 'SECURITY' && (current === 'EXITED' || current === 'OVERDUE') && status === 'RETURNED');

    if (!isValidTransition) {
      await logAction({
        actionType: 'UNAUTHORIZED_TRANSITION',
        description: `Blocked transition ${current} -> ${status} by ${role}`,
        userId,
        userRole: role,
        passId: id,
        ipAddress,
      });

      if (role === 'SECURITY' && current === 'EXITED' && status === 'EXITED') {
        return res.status(409).json({ message: 'Duplicate scan blocked: student has already checked out.' });
      }
      if (role === 'SECURITY' && current === 'RETURNED') {
        return res.status(409).json({ message: 'Duplicate scan blocked: pass is already marked RETURNED.' });
      }
      if (role === 'SECURITY' && current === 'EXPIRED') {
        return res.status(403).json({ message: 'Cannot process scan: outpass has EXPIRED.' });
      }
      return res.status(403).json({
        message: `Invalid or unauthorized status transition from ${current} to ${status} for role ${role}`,
      });
    }

    const now = formatMySqlDate();
    const updates = ['status = ?', 'updated_at = ?'];
    const params = [status, now];

    if (status === 'REJECTED') {
      updates.push('rejection_reason = ?');
      params.push(rejection_reason || null);
    }

    if (role === 'MENTOR' && status === 'PENDING_HOD') {
      updates.push('mentor_approved_at = ?', 'mentor_approved_by = ?');
      params.push(now, userId);
    } else if (role === 'HOD' && status === 'PENDING_WARDEN') {
      updates.push('hod_approved_at = ?', 'hod_approved_by = ?');
      params.push(now, userId);
    } else if (role === 'WARDEN' && status === 'APPROVED') {
      const rawToken = crypto.randomBytes(16).toString('hex');
      const signedToken = signQrToken(id, rawToken);
      updates.push('warden_approved_at = ?', 'warden_approved_by = ?', 'qr_token = ?');
      params.push(now, userId, signedToken);
    } else if (role === 'SECURITY' && status === 'EXITED') {
      updates.push('exit_time = ?', 'exit_verified_by = ?');
      params.push(now, userId);
    } else if (role === 'SECURITY' && status === 'RETURNED') {
      updates.push('entry_time = ?', 'entry_verified_by = ?');
      params.push(now, userId);
    }

    params.push(id);

    await db.execute(`UPDATE GatePass SET ${updates.join(', ')} WHERE id = ?`, params);

    const io = req.app.get('io');
    const studentMsg =
      status === 'REJECTED' && rejection_reason
        ? `Your gate pass was rejected: ${rejection_reason}`
        : `Your gate pass is now ${status.replace('_', ' ')}`;
    await notifyUser(io, gatePass.student_id, 'Pass Update', studentMsg);

    if (status === 'PENDING_HOD') {
      await notifyDepartmentRole(
        io,
        'HOD',
        gatePass.department,
        'Pending Approval',
        'A gate pass approved by Mentor is pending HOD approval.'
      );
    } else if (status === 'PENDING_WARDEN') {
      await notifyBlockRole(
        io,
        'WARDEN',
        gatePass.hostel_block,
        'Pending Approval',
        'A new gate pass request is pending warden approval.'
      );
    } else if (status === 'APPROVED') {
      await notifyRole(io, 'SECURITY', 'Pass Approved', 'An outpass has been approved for gate verification.');
    }

    await logAction({
      actionType: `PASS_${status}`,
      description: `Status changed ${current} -> ${status} by ${role}${rejection_reason ? ` (Reason: ${rejection_reason})` : ''}`,
      userId,
      userRole: role,
      passId: id,
      ipAddress,
    });

    res.status(200).json({ message: `Gate pass updated to ${status}` });
  } catch (error) {
    console.error('Update gate pass status error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.updateGatePassTimings = async (req, res) => {
  try {
    const { id } = req.params;
    const { out_date, return_date, reason } = req.body;
    const { role, userId } = req.user;
    const ipAddress = req.ip || req.connection?.remoteAddress;

    const [passes] = await db.execute(`${BASE_SELECT} WHERE gp.id = ?`, [id]);
    const gatePass = passes[0];

    if (!gatePass) {
      return res.status(404).json({ message: 'Gate pass not found' });
    }

    if (!isPassInScope(req.user, gatePass)) {
      await logAction({
        actionType: 'IDOR_BLOCKED',
        description: `Out-of-scope timing modification blocked for ${role}`,
        userId,
        userRole: role,
        passId: id,
        ipAddress,
      });
      return res.status(403).json({ message: 'Not authorized to modify timings outside your scope' });
    }

    if (['RETURNED', 'REJECTED', 'EXPIRED'].includes(gatePass.status)) {
      return res.status(400).json({ message: `Cannot modify timings on a ${gatePass.status} pass` });
    }

    const now = formatMySqlDate();
    const outFormatted = formatMySqlDate(out_date);
    const returnFormatted = formatMySqlDate(return_date);

    await db.execute(
      `UPDATE GatePass SET out_date = ?, return_date = ?, updated_at = ? WHERE id = ?`,
      [outFormatted, returnFormatted, now, id]
    );

    await logAction({
      actionType: 'TIMINGS_MODIFIED',
      description: `Authorized timing update by ${role}: Out ${outFormatted}, Return ${returnFormatted}${reason ? ` (${reason})` : ''}`,
      userId,
      userRole: role,
      passId: id,
      ipAddress,
    });

    res.status(200).json({ message: 'Outpass timings updated' });
  } catch (error) {
    console.error('Update timings error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.getPassAuditHistory = async (req, res) => {
  try {
    const { id } = req.params;

    const [passes] = await db.execute(`${BASE_SELECT} WHERE gp.id = ?`, [id]);
    if (passes.length === 0) {
      return res.status(404).json({ message: 'Gate pass not found' });
    }

    if (!isPassInScope(req.user, passes[0])) {
      return res.status(403).json({ message: 'Not authorized to view audit history for this pass' });
    }

    const [logs] = await db.execute(
      `SELECT al.*, u.name AS actor_name
       FROM AuditLog al
       LEFT JOIN User u ON al.userId = u.id
       WHERE al.passId = ?
       ORDER BY al.timestamp ASC`,
      [id]
    );

    res.status(200).json({ logs });
  } catch (error) {
    console.error('Get pass audit history error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

exports._helpers = {
  signQrToken,
  verifyQrSignature,
  isPassInScope,
  formatGatePassRow,
};
