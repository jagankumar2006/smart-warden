import { useState, useEffect, useCallback } from 'react';
import { UserPlus, Users, ShieldCheck } from 'lucide-react';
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
  HOD: 'Manage Department Mentors',
  MENTOR: 'Manage Assigned Students',
};

const AccountManagementPanel = () => {
  const { user, token } = useAuthStore();
  const { addToast } = useToastStore();
  const allowedRoles = ROLE_OPTIONS[user?.role] || [];

  const [accounts, setAccounts] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [targetRole, setTargetRole] = useState(allowedRoles[0]?.value || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [hostelBlock, setHostelBlock] = useState('');

  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';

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

        <div className="md:col-span-2 lg:col-span-3 flex justify-end">
          <button type="submit" disabled={submitting} className="btn-primary text-sm inline-flex items-center gap-2">
            <UserPlus size={16} />
            {submitting ? 'Creating Account...' : `Create ${activeRole} Account`}
          </button>
        </div>
      </form>

      <div className="pt-4 border-t border-zinc-100 dark:border-dark-border">
        <h4 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 mb-3 flex items-center gap-2">
          <Users size={15} /> Provisioned Accounts ({accounts.length})
        </h4>
        {loadingList ? (
          <p className="text-xs text-zinc-500 py-3">Loading accounts...</p>
        ) : accounts.length === 0 ? (
          <p className="text-xs text-zinc-500 py-3">No accounts provisioned under your scope yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-dark-border text-zinc-500 uppercase">
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Dept / Block</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-dark-border">
                {accounts.map((acc) => (
                  <tr key={acc.id}>
                    <td className="py-2.5 pr-3 font-medium text-zinc-900 dark:text-white">{acc.name}</td>
                    <td className="py-2.5 pr-3 text-zinc-500">{acc.email}</td>
                    <td className="py-2.5 pr-3">
                      <span className="px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 font-semibold">
                        {acc.role}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-zinc-500">
                      {[acc.department, acc.hostel_block].filter(Boolean).join(' • ') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AccountManagementPanel;
