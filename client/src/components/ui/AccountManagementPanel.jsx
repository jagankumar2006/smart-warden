import { useState, useEffect, useCallback } from 'react';
import { UserPlus, Users, ShieldCheck, UploadCloud, Download, AlertTriangle, CheckCircle2, Search } from 'lucide-react';
import useAuthStore from '../../store/useAuthStore';
import useToastStore from '../../store/useToastStore';

const ROLE_OPTIONS = {
  ADMIN: [
    { value: 'HOD', label: 'HOD (Head of Department)' },
    { value: 'WARDEN', label: 'Warden' },
    { value: 'SECURITY', label: 'Security Officer' },
  ],
  HOD: [{ value: 'MENTOR', label: 'Mentor (Class Incharge)' }],
  MENTOR: [{ value: 'STUDENT', label: 'Student' }],
};

const PANEL_TITLES = {
  ADMIN: 'Create HOD, Warden & Security Accounts',
  HOD: 'Manage Department Mentors & Students',
  MENTOR: 'Manage Assigned Students',
};

const AccountManagementPanel = () => {
  const { user, token } = useAuthStore();
  const { addToast } = useToastStore();
  const allowedRoles = ROLE_OPTIONS[user?.role] || [];

  const [accounts, setAccounts] = useState([]);
  const [accountSearch, setAccountSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [loadingList, setLoadingList] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [targetRole, setTargetRole] = useState(allowedRoles[0]?.value || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [hostelBlock, setHostelBlock] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [parentMobile1, setParentMobile1] = useState('');
  const [parentMobile2, setParentMobile2] = useState('');

  const [importFile, setImportFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState(null);

  const apiUrl = import.meta.env.VITE_API_URL;

  const fetchAccounts = useCallback(async () => {
    if (!token || allowedRoles.length === 0) return;
    try {
      const res = await fetch(`${apiUrl}/api/auth/accounts`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAccounts(data.accounts || []);
      }
    } catch {
      // handled silently
    } finally {
      setLoadingList(false);
    }
  }, [apiUrl, token, allowedRoles.length]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  if (allowedRoles.length === 0) return null;

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        email: email.trim(),
        password,
        role: targetRole || allowedRoles[0].value,
        ...(department ? { department: department.trim() } : {}),
        ...(hostelBlock ? { hostel_block: hostelBlock.trim() } : {}),
        ...(dateOfBirth ? { date_of_birth: dateOfBirth } : {}),
        ...(phoneNumber ? { phone_number: phoneNumber.trim() } : {}),
        ...(parentMobile1 ? { parent_mobile_1: parentMobile1.trim() } : {}),
        ...(parentMobile2 ? { parent_mobile_2: parentMobile2.trim() } : {}),
      };

      const res = await fetch(`${apiUrl}/api/auth/accounts`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);
      if (res.ok) {
        addToast(data?.message || 'Account created successfully', 'success');
        setName('');
        setEmail('');
        setPassword('');
        setHostelBlock('');
        setDateOfBirth('');
        setPhoneNumber('');
        setParentMobile1('');
        setParentMobile2('');
        fetchAccounts();
      } else {
        addToast(data?.message || 'Failed to create account', 'error');
      }
    } catch {
      addToast('Network error creating account', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const activeRole = targetRole || allowedRoles[0]?.value;

  const downloadTemplate = () => {
    const headers = [
      'Name',
      'Email',
      'Date of Birth',
      'Mobile Number',
      'Parent Mobile Number 1',
      'Parent Mobile Number 2',
      'Department',
      'Hostel Block',
    ];
    const sample = [
      'Karthik Raja',
      'karthik.cs24@kit.edu',
      '2005-08-14',
      '9840012345',
      '9840054321',
      '',
      user.department || 'Computer Science',
      'Block A',
    ];
    const csv = `${headers.join(',')}\r\n${sample.join(',')}\r\n`;
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart-warden-${activeRole.toLowerCase()}-import-template.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const downloadFailedRecords = () => {
    if (!importReport?.failedRecords?.length) return;
    const esc = (v) => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) {
        s = `'${s}`;
      }
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = [
      'Name',
      'Email',
      'Date of Birth',
      'Mobile Number',
      'Parent Mobile Number 1',
      'Parent Mobile Number 2',
      'Department',
      'Hostel Block',
      'Failure Reason',
    ];
    const rows = importReport.failedRecords.map((r) =>
      [
        r.name,
        r.email,
        r.date_of_birth,
        r.mobile_number,
        r.parent_mobile_1,
        r.parent_mobile_2,
        r.department,
        r.hostel_block,
        r.reason,
      ]
        .map(esc)
        .join(',')
    );
    const csv = `\uFEFF${headers.join(',')}\r\n${rows.join('\r\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `failed-${activeRole.toLowerCase()}-import-records.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const handleBulkImport = async (e) => {
    e.preventDefault();
    if (!importFile) {
      addToast('Please select a .csv or .xlsx file', 'warning');
      return;
    }
    setImporting(true);
    setImportReport(null);
    try {
      const formData = new FormData();
      formData.append('file', importFile);
      formData.append('role', activeRole);

      const res = await fetch(`${apiUrl}/api/auth/accounts/import`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const data = await res.json().catch(() => null);
      if (res.ok) {
        setImportReport(data);
        setImportFile(null);
        addToast(data?.message || 'Bulk import processed', data.failedCount > 0 ? 'warning' : 'success');
        fetchAccounts();
      } else {
        addToast(data?.message || 'Bulk import failed', 'error');
      }
    } catch {
      addToast('Network error during bulk import', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="glass-card p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 dark:border-dark-border pb-4">
        <div>
          <h3 className="text-lg font-bold dark:text-white flex items-center gap-2">
            <UserPlus size={19} className="text-primary-600" />
            {PANEL_TITLES[user.role]}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Strict role hierarchy enforced by Karpagam Institute of Technology
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300">
          <ShieldCheck size={13} /> {user.role} Authority
        </span>
      </div>

      <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
            Full Name
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={activeRole === 'STUDENT' ? 'e.g. Karthik Raja' : 'e.g. Dr. Meenakshi'}
            className="input-field text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
            College Email
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@kit.edu"
            className="input-field text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
            Temporary Password
          </label>
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Min 6 characters"
            className="input-field text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
            Account Role
          </label>
          <select
            value={activeRole}
            onChange={(e) => setTargetRole(e.target.value)}
            className="input-field text-sm"
            disabled={allowedRoles.length === 1}
          >
            {allowedRoles.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>

        {(activeRole === 'HOD' || activeRole === 'MENTOR' || activeRole === 'STUDENT') && (
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
              Department
            </label>
            <input
              type="text"
              required={activeRole === 'HOD' || activeRole === 'MENTOR'}
              value={user.role === 'HOD' || user.role === 'MENTOR' ? user.department || department : department}
              onChange={(e) => setDepartment(e.target.value)}
              disabled={Boolean((user.role === 'HOD' || user.role === 'MENTOR') && user.department)}
              placeholder="e.g. Computer Science"
              className="input-field text-sm disabled:opacity-70"
            />
          </div>
        )}

        {(activeRole === 'WARDEN' || activeRole === 'STUDENT') && (
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
              Hostel Block
            </label>
            <input
              type="text"
              required={activeRole === 'STUDENT'}
              value={hostelBlock}
              onChange={(e) => setHostelBlock(e.target.value)}
              placeholder="e.g. Block A (leave blank for Chief Warden)"
              className="input-field text-sm"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
            Date of Birth
          </label>
          <input
            type="date"
            value={dateOfBirth}
            onChange={(e) => setDateOfBirth(e.target.value)}
            className="input-field text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
            Mobile Number
          </label>
          <input
            type="tel"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="e.g. 9840012345"
            className="input-field text-sm"
          />
        </div>

        {activeRole === 'STUDENT' && (
          <>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Parent Mobile Number 1 *
              </label>
              <input
                type="tel"
                required
                value={parentMobile1}
                onChange={(e) => setParentMobile1(e.target.value)}
                placeholder="Mandatory parent mobile"
                className="input-field text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Parent Mobile Number 2 (Optional)
              </label>
              <input
                type="tel"
                value={parentMobile2}
                onChange={(e) => setParentMobile2(e.target.value)}
                placeholder="Optional alternate mobile"
                className="input-field text-sm"
              />
            </div>
          </>
        )}

        <div className="md:col-span-2 lg:col-span-3 flex justify-end">
          <button type="submit" disabled={submitting} className="btn-primary text-sm inline-flex items-center gap-2">
            <UserPlus size={16} />
            {submitting ? 'Creating Account...' : `Create ${activeRole} Account`}
          </button>
        </div>
      </form>

      {/* Bulk Import (.xlsx / .csv) */}
      <div className="pt-4 border-t border-zinc-100 dark:border-dark-border space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-2">
              <UploadCloud size={16} className="text-primary-600" />
              Bulk Account Import (.xlsx / .csv)
            </h4>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Temporary password <code className="font-mono">password123</code> is assigned with mandatory change on first login.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadTemplate}
            className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5 self-start"
          >
            <Download size={14} /> Sample Template (.csv)
          </button>
        </div>

        <form onSubmit={handleBulkImport} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <input
            type="file"
            accept=".csv,.xlsx"
            onChange={(e) => {
              const file = e.target.files?.[0] || null;
              if (file && file.size > 5 * 1024 * 1024) {
                addToast('Import file must be 5MB or smaller', 'warning');
                e.target.value = '';
                setImportFile(null);
                return;
              }
              setImportFile(file);
            }}
            className="input-field text-xs py-2 flex-1"
          />
          <button
            type="submit"
            disabled={importing || !importFile}
            className="btn-primary text-xs py-2 px-4 inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <UploadCloud size={15} />
            {importing ? 'Importing...' : `Import ${activeRole}s`}
          </button>
        </form>

        {importReport && (
          <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-dark-border space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-4 text-xs font-medium">
                <span className="text-zinc-600 dark:text-zinc-300">Total: {importReport.total}</span>
                <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 size={14} /> Created: {importReport.successCount}
                </span>
                <span className="text-red-600 dark:text-red-400 inline-flex items-center gap-1">
                  <AlertTriangle size={14} /> Failed: {importReport.failedCount}
                </span>
              </div>
              {importReport.failedCount > 0 && (
                <button
                  type="button"
                  onClick={downloadFailedRecords}
                  className="btn-secondary text-xs py-1 px-2.5 inline-flex items-center gap-1.5"
                >
                  <Download size={13} /> Download Failed Records (.csv)
                </button>
              )}
            </div>

            {importReport.failedRecords?.length > 0 && (
              <div className="overflow-x-auto max-h-56">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-dark-border text-zinc-500">
                      <th className="py-1.5 pr-3">Row</th>
                      <th className="py-1.5 pr-3">Name</th>
                      <th className="py-1.5 pr-3">Email</th>
                      <th className="py-1.5 pr-3">Failure Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/60 dark:divide-dark-border">
                    {importReport.failedRecords.map((rec, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 pr-3 font-mono text-zinc-500">#{rec.rowNumber}</td>
                        <td className="py-1.5 pr-3 text-zinc-800 dark:text-zinc-200">{rec.name || '—'}</td>
                        <td className="py-1.5 pr-3 text-zinc-600 dark:text-zinc-400">{rec.email || '—'}</td>
                        <td className="py-1.5 pr-3 text-red-600 dark:text-red-400">{rec.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="pt-4 border-t border-zinc-100 dark:border-dark-border">
        {(() => {
          const q = accountSearch.trim().toLowerCase();
          const distinctRoles = Array.from(new Set(accounts.map((a) => a.role)));
          const filteredAccounts = accounts.filter((acc) => {
            if (roleFilter !== 'ALL' && acc.role !== roleFilter) return false;
            if (!q) return true;
            return (
              acc.name?.toLowerCase().includes(q) ||
              acc.email?.toLowerCase().includes(q) ||
              acc.phone_number?.toLowerCase().includes(q) ||
              acc.parent_mobile_1?.toLowerCase().includes(q) ||
              acc.department?.toLowerCase().includes(q) ||
              acc.hostel_block?.toLowerCase().includes(q) ||
              acc.mentor_name?.toLowerCase().includes(q)
            );
          });

          return (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 mb-3">
                <h4 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-2">
                  <Users size={15} /> Provisioned Accounts ({filteredAccounts.length}{filteredAccounts.length !== accounts.length ? ` of ${accounts.length}` : ''})
                </h4>
                {accounts.length > 0 && (
                  <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                    <div className="relative w-full sm:w-64">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
                      <input
                        type="text"
                        value={accountSearch}
                        onChange={(e) => setAccountSearch(e.target.value)}
                        placeholder="Search name, email, phone..."
                        className="input-field pl-8 pr-7 py-1 text-xs w-full"
                      />
                      {accountSearch && (
                        <button
                          type="button"
                          onClick={() => setAccountSearch('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-xs"
                          aria-label="Clear account search"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                    {distinctRoles.length > 1 && (
                      <select
                        value={roleFilter}
                        onChange={(e) => setRoleFilter(e.target.value)}
                        className="input-field py-1 px-2.5 text-xs sm:w-32"
                        aria-label="Filter provisioned accounts by role"
                      >
                        <option value="ALL">All Roles</option>
                        {distinctRoles.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
              </div>
              {loadingList ? (
                <p className="text-xs text-zinc-500 py-3">Loading accounts...</p>
              ) : accounts.length === 0 ? (
                <p className="text-xs text-zinc-500 py-3">No accounts provisioned under your scope yet.</p>
              ) : filteredAccounts.length === 0 ? (
                <p className="text-xs text-zinc-500 py-3">No provisioned accounts match your search.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-200 dark:border-dark-border text-zinc-500 uppercase">
                        <th className="py-2 pr-4">Account</th>
                        <th className="py-2 px-4">Details</th>
                        <th className="py-2 px-4">Role</th>
                        <th className="py-2 pl-4">Dept / Block</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-dark-border">
                      {filteredAccounts.map((acc) => (
                        <tr key={acc.id}>
                          <td className="py-2.5 pr-4">
                            <div className="font-medium text-zinc-900 dark:text-white">{acc.name}</div>
                            <div className="text-[11px] text-zinc-500">{acc.email}</div>
                          </td>
                          <td className="py-2.5 px-4 text-zinc-500 space-y-0.5">
                            <div className="whitespace-nowrap">
                              DOB: {acc.date_of_birth ? new Date(acc.date_of_birth).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                            </div>
                            <div className="whitespace-nowrap">
                              Phone: {acc.phone_number || '—'}
                            </div>
                            {acc.parent_mobile_1 && (
                              <div className="whitespace-nowrap text-[11px] text-zinc-400">
                                Parent: {acc.parent_mobile_1}{acc.parent_mobile_2 ? ` / ${acc.parent_mobile_2}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            <span className="px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 font-semibold whitespace-nowrap">
                              {acc.role}
                            </span>
                          </td>
                          <td className="py-2.5 pl-4 text-zinc-500">
                            <div>{[acc.department, acc.hostel_block].filter(Boolean).join(' • ') || '—'}</div>
                            {acc.role === 'STUDENT' && acc.mentor_name && (
                              <div className="text-[11px] text-zinc-400">Mentor: {acc.mentor_name}</div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          );
        })()}
      </div>
    </div>
  );
};

export default AccountManagementPanel;
