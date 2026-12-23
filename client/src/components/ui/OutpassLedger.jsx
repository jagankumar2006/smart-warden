import { useState, useMemo, useEffect } from 'react';
import { Search, History, Clock, X, Edit2, ShieldCheck } from 'lucide-react';
import useAuthStore from '../../store/useAuthStore';
import useToastStore from '../../store/useToastStore';
import ExportControls from './ExportControls';

const STATUS_BADGE = {
  PENDING_MENTOR: { label: 'Pending Mentor', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300' },
  PENDING_HOD: { label: 'Pending HOD', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300' },
  PENDING_WARDEN: { label: 'Pending Warden', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300' },
  APPROVED: { label: 'Approved', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300' },
  REJECTED: { label: 'Rejected', cls: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300' },
  EXITED: { label: 'Checked Out', cls: 'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300' },
  RETURNED: { label: 'Returned', cls: 'bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-200' },
  EXPIRED: { label: 'Expired', cls: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400' },
  OVERDUE: { label: 'Overdue', cls: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300' },
};

const OutpassLedger = ({ passes, canEditTimings = false, onRefresh }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFilters, setDateFilters] = useState({ period: 'week', week: '', startDate: '', endDate: '' });
  const [ledgerPasses, setLedgerPasses] = useState(passes);
  const [loadingRange, setLoadingRange] = useState(false);
  const [auditModal, setAuditModal] = useState({ open: false, pass: null, logs: [], loading: false });
  const [timingModal, setTimingModal] = useState({ open: false, pass: null, out_date: '', return_date: '', reason: '' });
  const [savingTiming, setSavingTiming] = useState(false);

  const { token } = useAuthStore();
  const { addToast } = useToastStore();
  const apiUrl = import.meta.env.VITE_API_URL;

  useEffect(() => {
    if (dateFilters.period === 'week' && !dateFilters.week) {
      setLedgerPasses(passes);
      return;
    }

    if (dateFilters.period === 'custom' && !dateFilters.startDate && !dateFilters.endDate) {
      return;
    }

    let cancelled = false;
    const fetchRange = async () => {
      setLoadingRange(true);
      try {
        const params = new URLSearchParams();
        params.set('period', dateFilters.period);
        if (dateFilters.week) params.set('week', dateFilters.week);
        if (dateFilters.period === 'custom') {
          if (dateFilters.startDate) params.set('startDate', dateFilters.startDate);
          if (dateFilters.endDate) params.set('endDate', dateFilters.endDate);
        }
        const res = await fetch(`${apiUrl}/api/gatepass?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && !cancelled) {
          const data = await res.json();
          setLedgerPasses(data.gatePasses || []);
        }
      } catch {
        if (!cancelled) addToast('Failed to load historical ledger records', 'error');
      } finally {
        if (!cancelled) setLoadingRange(false);
      }
    };

    fetchRange();
    return () => {
      cancelled = true;
    };
  }, [dateFilters, passes, apiUrl, token, addToast]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = new Date();
    return ledgerPasses.filter((p) => {
      const matchesStatus =
        statusFilter === 'ALL'
          ? true
          : statusFilter === 'PENDING'
            ? p.status === 'PENDING_MENTOR' || p.status === 'PENDING_HOD' || p.status === 'PENDING_WARDEN'
            : p.status === statusFilter;
      const matchesQuery =
        !q ||
        p.id.toLowerCase().includes(q) ||
        p.student?.name?.toLowerCase().includes(q) ||
        p.student?.department?.toLowerCase().includes(q) ||
        p.student?.hostel_block?.toLowerCase().includes(q);
      let matchesDate = true;
      if (dateFilters.week) {
        matchesDate = p.week_key === dateFilters.week;
      } else if (dateFilters.period === 'week') {
        const weekAgo = new Date(now.getTime() - 7 * 86400000);
        matchesDate = new Date(p.out_date) >= weekAgo;
      } else if (dateFilters.period === 'month') {
        const monthAgo = new Date(now.getTime() - 30 * 86400000);
        matchesDate = new Date(p.created_at || p.out_date) >= monthAgo;
      } else if (dateFilters.period === 'custom') {
        const dt = new Date(p.out_date);
        if (dateFilters.startDate && dt < new Date(dateFilters.startDate)) matchesDate = false;
        if (dateFilters.endDate && dt > new Date(`${dateFilters.endDate}T23:59:59`)) matchesDate = false;
      }
      return matchesStatus && matchesQuery && matchesDate;
    });
  }, [ledgerPasses, search, statusFilter, dateFilters]);

  const openAudit = async (pass) => {
    setAuditModal({ open: true, pass, logs: [], loading: true });
    try {
      const res = await fetch(`${apiUrl}/api/gatepass/${pass.id}/audit`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAuditModal({ open: true, pass, logs: data.logs || [], loading: false });
      } else {
        setAuditModal((prev) => ({ ...prev, loading: false }));
      }
    } catch {
      setAuditModal((prev) => ({ ...prev, loading: false }));
    }
  };

  const openTimingEdit = (pass) => {
    const toLocalInput = (d) => {
      const dt = new Date(d);
      dt.setMinutes(dt.getMinutes() - dt.getTimezoneOffset());
      return dt.toISOString().slice(0, 16);
    };
    setTimingModal({
      open: true,
      pass,
      out_date: toLocalInput(pass.out_date),
      return_date: toLocalInput(pass.return_date),
      reason: '',
    });
  };

  const saveTimings = async (e) => {
    e.preventDefault();
    if (!timingModal.pass) return;
    setSavingTiming(true);
    try {
      const res = await fetch(`${apiUrl}/api/gatepass/${timingModal.pass.id}/timings`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          out_date: new Date(timingModal.out_date).toISOString(),
          return_date: new Date(timingModal.return_date).toISOString(),
          reason: timingModal.reason || undefined,
        }),
      });
      if (res.ok) {
        addToast('Authorized timings updated and logged', 'success');
        setTimingModal({ open: false, pass: null, out_date: '', return_date: '', reason: '' });
        if (onRefresh) onRefresh();
      } else {
        const data = await res.json().catch(() => null);
        addToast(data?.message || 'Failed to update timings', 'error');
      }
    } catch {
      addToast('Network error updating timings', 'error');
    } finally {
      setSavingTiming(false);
    }
  };

  return (
    <div className="glass-card p-6 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold dark:text-white flex items-center gap-2">
            <ShieldCheck size={20} className="text-primary-600" />
            Central Outpass Ledger
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Synchronized record of authorized timings, gate scans, and officer verifications
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-2.5 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, block, pass ID..."
              className="input-field pl-9 text-sm w-full sm:w-64"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-field text-sm w-full sm:w-44"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="EXITED">Checked Out</option>
            <option value="OVERDUE">Overdue</option>
            <option value="RETURNED">Returned</option>
            <option value="EXPIRED">Expired</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>
      </div>

      <ExportControls
        defaultPeriod="week"
        statusFilter={statusFilter}
        search={search}
        onFilterChange={(f) => setDateFilters(f)}
      />

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-zinc-200 dark:border-dark-border text-xs uppercase text-zinc-500 dark:text-zinc-400">
              <th className="py-3 px-3">Pass / Student</th>
              <th className="py-3 px-3">Authorized Out / In</th>
              <th className="py-3 px-3">Actual Exit / Return</th>
              <th className="py-3 px-3">Security Officer(s)</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-dark-border">
            {loadingRange ? (
              <tr>
                <td colSpan="6" className="py-8 text-center text-zinc-500">
                  Loading ledger records...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan="6" className="py-8 text-center text-zinc-500">
                  No outpass records match your filter.
                </td>
              </tr>
            ) : (
              filtered.map((pass) => {
                const badge = STATUS_BADGE[pass.status] || {
                  label: pass.status,
                  cls: 'bg-zinc-100 text-zinc-700',
                };
                return (
                  <tr key={pass.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30">
                    <td className="py-3 px-3">
                      <div className="font-semibold text-zinc-900 dark:text-white">
                        {pass.student?.name}
                      </div>
                      <div className="text-xs text-zinc-500 font-mono">
                        {pass.id.split('-')[0].toUpperCase()} • {pass.student?.hostel_block || '-'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                      <div>Out: {new Date(pass.out_date).toLocaleString()}</div>
                      <div>In: {new Date(pass.return_date).toLocaleString()}</div>
                    </td>
                    <td className="py-3 px-3 text-xs text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                      <div>
                        Exit: {pass.exit_time ? new Date(pass.exit_time).toLocaleString() : '—'}
                      </div>
                      <div>
                        Return: {pass.entry_time ? new Date(pass.entry_time).toLocaleString() : '—'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-zinc-600 dark:text-zinc-400">
                      <div>Out: {pass.officers?.exit_security || '—'}</div>
                      <div>In: {pass.officers?.entry_security || '—'}</div>
                    </td>
                    <td className="py-3 px-3">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        onClick={() => openAudit(pass)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-zinc-200 dark:border-dark-border hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
                        title="View Audit History"
                      >
                        <History size={13} /> Audit
                      </button>
                      {canEditTimings && !['RETURNED', 'REJECTED', 'EXPIRED'].includes(pass.status) && (
                        <button
                          onClick={() => openTimingEdit(pass)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-primary-200 dark:border-primary-800 text-primary-700 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20"
                          title="Modify Authorized Timings"
                        >
                          <Edit2 size={13} /> Timings
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Audit History Modal */}
      {auditModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-dark-card w-full max-w-lg rounded-xl border border-zinc-200 dark:border-dark-border shadow-xl overflow-hidden">
            <div className="p-4 border-b border-zinc-100 dark:border-dark-border flex justify-between items-center">
              <h4 className="font-bold dark:text-white flex items-center gap-2">
                <History size={18} className="text-primary-600" />
                Audit History — {auditModal.pass?.id.split('-')[0].toUpperCase()}
              </h4>
              <button
                onClick={() => setAuditModal({ open: false, pass: null, logs: [], loading: false })}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 max-h-96 overflow-y-auto space-y-3">
              {auditModal.loading ? (
                <p className="text-sm text-zinc-500 text-center py-6">Loading audit trail...</p>
              ) : auditModal.logs.length === 0 ? (
                <p className="text-sm text-zinc-500 text-center py-6">No audit entries recorded for this pass.</p>
              ) : (
                auditModal.logs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-dark-border text-xs space-y-1"
                  >
                    <div className="flex justify-between font-semibold text-zinc-900 dark:text-white">
                      <span>{log.actionType}</span>
                      <span className="text-zinc-500 font-normal">
                        {new Date(log.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-zinc-600 dark:text-zinc-300">{log.description}</p>
                    <p className="text-zinc-400">
                      Actor: {log.actor_name || log.userId || 'System'} ({log.userRole || 'SYSTEM'})
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Warden Timing Edit Modal */}
      {timingModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <form
            onSubmit={saveTimings}
            className="bg-white dark:bg-dark-card w-full max-w-md rounded-xl border border-zinc-200 dark:border-dark-border shadow-xl overflow-hidden"
          >
            <div className="p-4 border-b border-zinc-100 dark:border-dark-border flex justify-between items-center">
              <h4 className="font-bold dark:text-white flex items-center gap-2">
                <Clock size={18} className="text-primary-600" />
                Modify Authorized Timings
              </h4>
              <button
                type="button"
                onClick={() => setTimingModal({ open: false, pass: null, out_date: '', return_date: '', reason: '' })}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Authorized Out Time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={timingModal.out_date}
                  onChange={(e) => setTimingModal((prev) => ({ ...prev, out_date: e.target.value }))}
                  className="input-field text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Expected In Time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={timingModal.return_date}
                  onChange={(e) => setTimingModal((prev) => ({ ...prev, return_date: e.target.value }))}
                  className="input-field text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Reason for Modification
                </label>
                <input
                  type="text"
                  required
                  value={timingModal.reason}
                  onChange={(e) => setTimingModal((prev) => ({ ...prev, reason: e.target.value }))}
                  placeholder="e.g. Approved extension due to train delay"
                  className="input-field text-sm"
                />
              </div>
            </div>
            <div className="p-4 border-t border-zinc-100 dark:border-dark-border flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTimingModal({ open: false, pass: null, out_date: '', return_date: '', reason: '' })}
                className="btn-secondary text-sm"
              >
                Cancel
              </button>
              <button type="submit" disabled={savingTiming} className="btn-primary text-sm">
                {savingTiming ? 'Saving...' : 'Save Timings'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default OutpassLedger;
