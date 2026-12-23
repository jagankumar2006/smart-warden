import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Check, X, FileText, User, Phone, MessageCircle, AlertTriangle, ShieldCheck } from 'lucide-react';
import useAuthStore from '../../store/useAuthStore';
import useToastStore from '../../store/useToastStore';
import RejectReasonModal from '../../components/ui/RejectReasonModal';
import ExportControls from '../../components/ui/ExportControls';
import AccountManagementPanel from '../../components/ui/AccountManagementPanel';
import { DashboardSkeleton } from '../../components/ui/SkeletonLoader';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';

const formatWhatsAppPhone = (rawNumber) => {
  const digits = String(rawNumber || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits.length >= 10 ? digits : null;
};

const formatDateTimeReadable = (value) =>
  new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

const assessPassRisk = (pass, allPasses) => {
  const triggers = [];
  const outDate = new Date(pass.out_date);
  const returnDate = new Date(pass.return_date);
  const durationHours = (returnDate.getTime() - outDate.getTime()) / (1000 * 60 * 60);

  if (outDate.toDateString() !== returnDate.toDateString() || durationHours > 12) {
    triggers.push('Overnight / multi-day leave');
  }

  const outHour = outDate.getHours();
  const returnHour = returnDate.getHours();
  if (outHour >= 19 || outHour < 6 || returnHour >= 20 || returnHour < 6) {
    triggers.push('Late-hour transit');
  }

  const hasOverdueHistory = allPasses.some(
    (p) =>
      p.student_id === pass.student_id &&
      p.id !== pass.id &&
      (p.status === 'OVERDUE' || (p.entry_time && new Date(p.entry_time) > new Date(p.return_date)))
  );
  if (hasOverdueHistory) {
    triggers.push('Past late return');
  }

  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recentCount = allPasses.filter(
    (p) => p.student_id === pass.student_id && new Date(p.created_at).getTime() >= sevenDaysAgo
  ).length;
  if (recentCount >= 3) {
    triggers.push('Frequent requests (7d)');
  }

  return { isHighRisk: triggers.length > 0, triggers };
};

const MentorDashboard = () => {
  const [passes, setPasses] = useState([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingId, setLoadingId] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const { token } = useAuthStore();
  const { addToast } = useToastStore();
  const location = useLocation();

  const fetchPasses = async () => {
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/gatepass`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPasses(data.gatePasses);
      }
    } catch (error) {
      console.error('Error fetching passes:', error);
    } finally {
      setInitialLoading(false);
    }
  };

  useEffect(() => {
    fetchPasses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (initialLoading) return <DashboardSkeleton />;

  const handleCallParent = async (pass) => {
    const parentNumber = pass.student?.parent_mobile_1 || pass.student?.emergency_contact;
    if (!parentNumber) {
      addToast('No parent mobile number registered for this student.', 'warning');
      return;
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(parentNumber);
      } else {
        const el = document.createElement('textarea');
        el.value = parentNumber;
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        el.remove();
      }
      addToast('Parent mobile number copied successfully', 'success');
    } catch {
      addToast(`Parent mobile: ${parentNumber}`, 'info');
    }
  };

  const handleWhatsAppParent = (pass) => {
    const rawNumber = pass.student?.parent_mobile_1 || pass.student?.emergency_contact;
    const waPhone = formatWhatsAppPhone(rawNumber);
    if (!waPhone) {
      addToast('No valid parent mobile number registered for WhatsApp.', 'warning');
      return;
    }

    const studentName = pass.student?.name || 'Student';
    const outStr = formatDateTimeReadable(pass.out_date);
    const returnStr = formatDateTimeReadable(pass.return_date);
    const reason = pass.reason || 'Personal';

    const message = [
      'Karpagam Institute of Technology - Smart Warden Hostel Outpass',
      '',
      '[English]',
      'Dear Parent,',
      `Your ward ${studentName} has applied for a hostel outpass.`,
      `• Out Time: ${outStr}`,
      `• Expected Return: ${returnStr}`,
      `• Reason: ${reason}`,
      'Please reply YES if you are aware and approve this outing.',
      '',
      '[தமிழ்]',
      'அன்புள்ள பெற்றோருக்கு,',
      `உங்கள் மகன்/மகள் ${studentName} விடுதியிலிருந்து வெளியே செல்வதற்கான (Outpass) அனுமதி கோரியுள்ளார்.`,
      `• வெளியே செல்லும் நேரம்: ${outStr}`,
      `• திரும்பி வரும் நேரம்: ${returnStr}`,
      `• காரணம்: ${reason}`,
      'நீங்கள் இதற்கு சம்மதிக்கிறீர்கள் என்றால் YES என பதில் அனுப்பவும்.',
    ].join('\n');

    window.open(`https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

  const handleAction = async (id, action, rejectionReason = '') => {
    setLoadingId(id);
    const nextStatus = action === 'approve' ? 'PENDING_HOD' : 'REJECTED';

    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/gatepass/${id}/status`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          status: nextStatus,
          ...(nextStatus === 'REJECTED' ? { rejection_reason: rejectionReason } : {}),
        }),
      });

      if (res.ok) {
        addToast(
          nextStatus === 'PENDING_HOD' ? 'Pass forwarded to HOD' : 'Pass rejected with reason',
          'success'
        );
        setRejectTarget(null);
        fetchPasses();
      } else {
        const err = await res.json().catch(() => null);
        addToast(err?.message || 'Action failed', 'error');
      }
    } catch {
      addToast('Network error', 'error');
    } finally {
      setLoadingId(null);
    }
  };

  const pendingPasses = passes.filter((p) => p.status === 'PENDING_MENTOR');
  const historyPasses = passes.filter((p) => p.status !== 'PENDING_MENTOR');

  const statusCounts = passes.reduce((acc, p) => {
    acc[p.status] = (acc[p.status] || 0) + 1;
    return acc;
  }, {});

  const pieData = [
    { name: 'Pending Mentor', value: statusCounts['PENDING_MENTOR'] || 0 },
    {
      name: 'Forwarded / Approved',
      value:
        (statusCounts['PENDING_HOD'] || 0) +
        (statusCounts['PENDING_WARDEN'] || 0) +
        (statusCounts['APPROVED'] || 0) +
        (statusCounts['EXITED'] || 0) +
        (statusCounts['RETURNED'] || 0),
    },
    { name: 'Rejected', value: statusCounts['REJECTED'] || 0 },
  ];
  const COLORS = ['#F59E0B', '#10B981', '#EF4444'];

  const recentDays = Array.from({ length: 5 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (4 - i));
    return d.toISOString().split('T')[0];
  });

  const barData = recentDays.map((date) => {
    const dayPasses = passes.filter((p) => p.created_at && p.created_at.startsWith(date));
    return {
      date: new Date(date).toLocaleDateString('en-US', { weekday: 'short' }),
      requests: dayPasses.length,
    };
  });

  return (
    <div className="space-y-10">
      <div>
        <h2 className="text-2xl font-bold dark:text-white">Mentor (Class Incharge) Dashboard</h2>
        <p className="text-zinc-500 dark:text-zinc-400">First-level outpass review for your assigned students</p>
      </div>

      {location.pathname === '/' ? (
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="glass-card p-6 border-l-4 border-l-primary-600">
              <h3 className="text-zinc-500 dark:text-zinc-400 text-sm font-medium">Total Processed</h3>
              <p className="text-3xl font-bold text-zinc-900 dark:text-white mt-2">{historyPasses.length}</p>
            </div>
            <div className="glass-card p-6 border-l-4 border-l-amber-500">
              <h3 className="text-zinc-500 dark:text-zinc-400 text-sm font-medium">Action Required</h3>
              <p className="text-3xl font-bold text-zinc-900 dark:text-white mt-2">{pendingPasses.length}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="glass-card p-6">
              <h3 className="text-lg font-bold dark:text-white mb-6">Requests (Last 5 Days)</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#374151" opacity={0.2} />
                    <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: '#6B7280' }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fill: '#6B7280' }} allowDecimals={false} />
                    <Tooltip
                      cursor={{ fill: 'rgba(0,0,0,0.05)' }}
                      contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }}
                    />
                    <Bar dataKey="requests" fill="#0d9488" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-card p-6">
              <h3 className="text-lg font-bold dark:text-white mb-6">Overall Distribution</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                      {pieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex justify-center space-x-6 mt-4">
                  {pieData.map((entry, index) => (
                    <div key={entry.name} className="flex items-center text-sm text-zinc-600 dark:text-zinc-400">
                      <span className="w-3 h-3 rounded-full mr-2" style={{ backgroundColor: COLORS[index] }}></span>
                      {entry.name}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {pendingPasses.length > 0 && (
            <div className="glass-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold dark:text-white">
                  Pending Student Applications ({pendingPasses.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-dark-border text-xs uppercase text-zinc-500">
                      <th className="py-2.5 pr-3">Student</th>
                      <th className="py-2.5 pr-3">Risk Check</th>
                      <th className="py-2.5 pr-3">Reason</th>
                      <th className="py-2.5 pr-3">Out / Expected In</th>
                      <th className="py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-dark-border">
                    {pendingPasses.map((pass) => {
                      const risk = assessPassRisk(pass, passes);
                      return (
                      <tr key={pass.id}>
                        <td className="py-3 pr-3 font-medium dark:text-white">
                          <div>{pass.student.name}</div>
                          <div className="text-xs text-zinc-500">{pass.student.hostel_block || '—'}</div>
                        </td>
                        <td className="py-3 pr-3">
                          {risk.isHighRisk ? (
                            <div>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 whitespace-nowrap">
                                <AlertTriangle size={12} /> Call Recommended
                              </span>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                                {risk.triggers.join(' • ')}
                              </div>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 whitespace-nowrap">
                              <ShieldCheck size={12} /> Low Risk (Routine)
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-3 text-xs text-zinc-600 dark:text-zinc-300 max-w-xs truncate">
                          {pass.reason}
                        </td>
                        <td className="py-3 pr-3 text-xs text-zinc-500 whitespace-nowrap">
                          <div>Out: {new Date(pass.out_date).toLocaleString()}</div>
                          <div>In: {new Date(pass.return_date).toLocaleString()}</div>
                        </td>
                        <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleWhatsAppParent(pass)}
                            className="text-xs py-1 px-2.5 inline-flex items-center gap-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:text-emerald-400 dark:hover:bg-emerald-900/40 font-medium transition-colors"
                            title="Send bilingual Tamil & English confirmation on WhatsApp"
                          >
                            <MessageCircle size={13} /> WhatsApp
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCallParent(pass)}
                            className={`text-xs py-1 px-2.5 inline-flex items-center gap-1 rounded-lg font-medium transition-colors ${
                              risk.isHighRisk
                                ? 'bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-900/30 dark:text-amber-300'
                                : 'btn-secondary'
                            }`}
                          >
                            <Phone size={13} /> Call Parent
                          </button>
                          <button
                            type="button"
                            disabled={loadingId === pass.id}
                            onClick={() => setRejectTarget(pass)}
                            className="text-xs py-1 px-2.5 inline-flex items-center gap-1 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40 font-medium transition-colors"
                          >
                            <X size={13} /> Reject
                          </button>
                          <button
                            type="button"
                            disabled={loadingId === pass.id}
                            onClick={() => handleAction(pass.id, 'approve')}
                            className="btn-primary text-xs py-1 px-2.5 inline-flex items-center gap-1"
                          >
                            <Check size={13} /> Approve
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <AccountManagementPanel />
        </div>
      ) : (
        <>
          <ExportControls />
          <div>
            <h3 className="text-lg font-semibold text-zinc-700 dark:text-zinc-300 mb-4">Requires Mentor Approval</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {pendingPasses.length === 0 ? (
                <div className="col-span-full p-8 text-center glass-card">
                  <p className="text-zinc-500 dark:text-zinc-400">No pending requests from your students.</p>
                </div>
              ) : (
                pendingPasses.map((pass) => {
                  const risk = assessPassRisk(pass, passes);
                  return (
                  <motion.div
                    key={pass.id}
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="glass-card p-6 flex flex-col"
                  >
                    <div className="flex justify-between items-start mb-4">
                      <div className="flex items-center space-x-3">
                        <div className="w-10 h-10 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center text-primary-700 dark:text-primary-400 overflow-hidden">
                          {pass.student.profile_image ? (
                            <img
                              src={
                                pass.student.profile_image?.startsWith('http')
                                  ? pass.student.profile_image
                                  : `${import.meta.env.VITE_API_URL}${pass.student.profile_image}`
                              }
                              alt="Profile"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <User size={20} />
                          )}
                        </div>
                        <div>
                          <h3 className="font-bold text-zinc-900 dark:text-white">{pass.student.name}</h3>
                          <p className="text-sm text-zinc-500 dark:text-zinc-400">
                            {pass.student.department} • {pass.student.hostel_block}
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 text-xs font-semibold bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 rounded-full">
                        Pending Mentor
                      </span>
                    </div>

                    <div className="space-y-3 flex-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        {risk.isHighRisk ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                            <AlertTriangle size={14} /> Call Recommended: {risk.triggers.join(' • ')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                            <ShieldCheck size={14} /> Low Risk — Routine Daytime Pass
                          </span>
                        )}
                      </div>
                      <div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 font-semibold uppercase">Reason</p>
                        <p className="text-sm text-zinc-800 dark:text-zinc-200 mt-1">{pass.reason}</p>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-zinc-50 dark:bg-zinc-800/50 p-2 rounded-lg">
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">Out Time</p>
                          <p className="text-sm font-medium dark:text-zinc-200">{new Date(pass.out_date).toLocaleString()}</p>
                        </div>
                        <div className="bg-zinc-50 dark:bg-zinc-800/50 p-2 rounded-lg">
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">Expected In</p>
                          <p className="text-sm font-medium dark:text-zinc-200">{new Date(pass.return_date).toLocaleString()}</p>
                        </div>
                      </div>
                      {pass.document_url && (
                        <a
                          href={
                            pass.document_url?.startsWith('http')
                              ? pass.document_url
                              : `${import.meta.env.VITE_API_URL}${pass.document_url}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center text-sm text-primary-600 hover:underline mt-2"
                        >
                          <FileText size={16} className="mr-1" /> View Attachment
                        </a>
                      )}
                    </div>

                    <div className="mt-6 flex flex-wrap gap-2 pt-4 border-t border-zinc-100 dark:border-dark-border">
                      <button
                        type="button"
                        onClick={() => handleWhatsAppParent(pass)}
                        className="flex items-center justify-center px-3 py-2.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:text-emerald-400 dark:hover:bg-emerald-900/40 text-sm font-medium transition-colors"
                        title="Send bilingual Tamil & English confirmation on WhatsApp"
                      >
                        <MessageCircle size={16} className="mr-1.5" /> WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCallParent(pass)}
                        className={`flex items-center justify-center px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                          risk.isHighRisk
                            ? 'bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-900/30 dark:text-amber-300'
                            : 'btn-secondary'
                        }`}
                        title="Copy parent's mobile number"
                      >
                        <Phone size={16} className="mr-1.5" /> Call Parent
                      </button>
                      <button
                        disabled={loadingId === pass.id}
                        onClick={() => setRejectTarget(pass)}
                        className="flex-1 flex items-center justify-center py-2.5 bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40 rounded-lg font-medium transition-colors"
                      >
                        <X size={18} className="mr-1" /> Reject
                      </button>
                      <button
                        disabled={loadingId === pass.id}
                        onClick={() => handleAction(pass.id, 'approve')}
                        className="flex-1 flex items-center justify-center py-2.5 btn-primary"
                      >
                        <Check size={18} className="mr-1" /> Forward to HOD
                      </button>
                    </div>
                  </motion.div>
                  );
                })
              )}
            </div>
          </div>

          {historyPasses.length > 0 && (
            <div>
              <h3 className="text-lg font-semibold text-zinc-700 dark:text-zinc-300 mb-4">Past Actions</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {historyPasses.map((pass) => (
                  <div key={pass.id} className="glass-card p-6 flex flex-col opacity-80">
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <h4 className="font-bold text-zinc-900 dark:text-white">{pass.student.name}</h4>
                        <p className="text-xs text-zinc-500">
                          {pass.student.department} • {pass.student.hostel_block}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 text-xs font-semibold rounded-full ${
                          pass.status === 'REJECTED'
                            ? 'bg-red-100 text-red-600'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {pass.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-sm text-zinc-700 dark:text-zinc-300">{pass.reason}</p>
                    {pass.rejection_reason && (
                      <p className="text-xs text-red-500 mt-2">Rejection Reason: {pass.rejection_reason}</p>
                    )}
                    <div className="mt-3 pt-3 border-t border-zinc-100 dark:border-dark-border flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleCallParent(pass)}
                        className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
                      >
                        <Phone size={13} /> Call Parent
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <RejectReasonModal
        isOpen={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        studentName={rejectTarget?.student?.name}
        loading={loadingId === rejectTarget?.id}
        onConfirm={(reason) => handleAction(rejectTarget.id, 'reject', reason)}
      />
    </div>
  );
};

export default MentorDashboard;
