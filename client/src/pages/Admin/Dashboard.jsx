import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Users, FileText, Settings, ShieldAlert, Edit2, Trash2, CheckCircle, XCircle, BarChart2, Activity, MapPin } from 'lucide-react';
import useAuthStore from '../../store/useAuthStore';
import useToastStore from '../../store/useToastStore';
import AuditLogsTab from './AuditLogsTab';
import AnalyticsTab from './AnalyticsTab';
import DepartmentsTab from './DepartmentsTab';
import ExportControls from '../../components/ui/ExportControls';
import AccountManagementPanel from '../../components/ui/AccountManagementPanel';

const AdminDashboard = () => {
  const { token, user } = useAuthStore();
  const { addToast } = useToastStore();
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState({ users: {}, passes: {} });
  const [loading, setLoading] = useState(true);
  const [editingUserId, setEditingUserId] = useState(null);
  const [editRole, setEditRole] = useState('');
  const [editMentorId, setEditMentorId] = useState('');
  const [confirmDeleteUser, setConfirmDeleteUser] = useState(null);
  const [deletingUserId, setDeletingUserId] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');

  const fetchData = useCallback(async () => {
    try {
      const [usersRes, statsRes] = await Promise.all([
        fetch(`${import.meta.env.VITE_API_URL}/api/admin/users`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${import.meta.env.VITE_API_URL}/api/admin/stats`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);

      if (usersRes.ok && statsRes.ok) {
        const usersData = await usersRes.json();
        const statsData = await statsRes.json();
        setUsers(usersData.users);
        setStats(statsData.stats);
      } else {
        addToast('Failed to fetch admin data', 'error');
      }
    } catch (error) {
      console.error(error);
      addToast('Network error', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, addToast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleUpdateRole = async (userId) => {
    if (userId === user.id) return;
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/admin/users/${userId}`, {
        method: 'PATCH',
        headers: { 
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}` 
        },
        body: JSON.stringify({ role: editRole, mentor_id: editRole === 'STUDENT' ? (editMentorId || null) : null })
      });

      if (res.ok) {
        addToast('User role updated successfully', 'success');
        setEditingUserId(null);
        fetchData(); // Refresh the list
      } else {
        const errorData = await res.json().catch(() => null);
        addToast(errorData?.message || 'Failed to update role', 'error');
      }
    } catch (error) {
      console.error(error);
      addToast('Network error', 'error');
    }
  };

  const handleDeleteUser = async () => {
    if (!confirmDeleteUser || confirmDeleteUser.id === user.id) return;
    setDeletingUserId(confirmDeleteUser.id);
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/admin/users/${confirmDeleteUser.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (res.ok) {
        addToast('User deleted successfully', 'success');
        setConfirmDeleteUser(null);
        fetchData();
      } else {
        const errorData = await res.json().catch(() => null);
        addToast(errorData?.message || 'Failed to delete user', 'error');
      }
    } catch (error) {
      console.error(error);
      addToast('Network error', 'error');
    } finally {
      setDeletingUserId(null);
    }
  };

  const totalUsers = Object.values(stats.users || {}).reduce((a, b) => a + b, 0);
  const totalPasses = Object.values(stats.passes || {}).reduce((a, b) => a + b, 0);
  const pendingPasses = (stats.passes?.PENDING_HOD || 0) + (stats.passes?.PENDING_WARDEN || 0);

  if (loading) {
    return <div className="flex justify-center items-center h-full"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div></div>;
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
          Admin Control Center
        </h1>
        <p className="text-gray-500 dark:text-gray-400 mt-2">Manage users and monitor system health.</p>
      </header>

      {/* Tabs */}
      <div className="flex space-x-1 border-b border-gray-200 dark:border-gray-700">
        <button
          onClick={() => setActiveTab('overview')}
          className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'overview'
              ? 'border-primary-600 text-primary-600 dark:text-primary-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300'
          }`}
        >
          <Users size={18} /> Users
        </button>
        <button
          onClick={() => setActiveTab('analytics')}
          className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'analytics'
              ? 'border-primary-600 text-primary-600 dark:text-primary-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300'
          }`}
        >
          <BarChart2 size={18} /> Analytics
        </button>
        <button
          onClick={() => setActiveTab('audit-logs')}
          className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'audit-logs'
              ? 'border-primary-600 text-primary-600 dark:text-primary-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300'
          }`}
        >
          <Activity size={18} /> Audit Logs
        </button>
        <button
          onClick={() => setActiveTab('departments')}
          className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'departments'
              ? 'border-primary-600 text-primary-600 dark:text-primary-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300'
          }`}
        >
          <MapPin size={18} /> Hostels & Depts
        </button>
      </div>

      {activeTab === 'analytics' && <AnalyticsTab />}
      {activeTab === 'audit-logs' && <AuditLogsTab />}
      {activeTab === 'departments' && <DepartmentsTab />}

      {activeTab === 'overview' && (
        <>
          <div className="space-y-3">
            <ExportControls />
            <div className="flex justify-end">
              <button
                onClick={async () => {
                  try {
                    const res = await fetch(
                      `${import.meta.env.VITE_API_URL}/api/gatepass/archive-old`,
                      { method: 'POST', headers: { Authorization: `Bearer ${token}` } }
                    );
                    const data = await res.json().catch(() => null);
                    if (res.ok) addToast(data?.message || 'Archived old passes', 'success');
                    else addToast(data?.message || 'Archival failed', 'error');
                  } catch {
                    addToast('Network error during archival', 'error');
                  }
                }}
                className="btn-secondary text-xs py-1.5 px-3"
              >
                Archive Records Older Than 6 Months
              </button>
            </div>
          </div>
          {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="glass-card p-6 border-l-4 border-l-primary-600">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 font-medium">Total Users</p>
              <h3 className="text-3xl font-bold dark:text-white mt-1">{totalUsers}</h3>
            </div>
            <div className="w-12 h-12 bg-primary-100 dark:bg-primary-900/30 rounded-full flex items-center justify-center text-primary-600 dark:text-primary-400">
              <Users size={24} />
            </div>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="glass-card p-6 border-l-4 border-l-green-500">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">Total Passes Issued</p>
              <h3 className="text-3xl font-bold dark:text-white mt-1">{totalPasses}</h3>
            </div>
            <div className="w-12 h-12 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center text-green-600 dark:text-green-400">
              <FileText size={24} />
            </div>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="glass-card p-6 border-l-4 border-l-amber-500">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">Pending Approvals</p>
              <h3 className="text-3xl font-bold dark:text-white mt-1">{pendingPasses}</h3>
            </div>
            <div className="w-12 h-12 bg-amber-100 dark:bg-amber-900/30 rounded-full flex items-center justify-center text-amber-600 dark:text-amber-400">
              <ShieldAlert size={24} />
            </div>
          </div>
        </motion.div>
      </div>

      {/* User Management */}
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="glass-card p-6">
        <h2 className="text-xl font-bold dark:text-white mb-6 flex items-center gap-2">
          <Settings className="text-primary-500" />
          User Management
        </h2>
        
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b dark:border-gray-700 text-gray-500 dark:text-gray-400 text-sm">
                <th className="pb-3 font-medium">Name</th>
                <th className="pb-3 font-medium">Email</th>
                <th className="pb-3 font-medium">Role</th>
                <th className="pb-3 font-medium">DOB</th>
                <th className="pb-3 font-medium">Contact</th>
                <th className="pb-3 font-medium">Department/Block</th>
                <th className="pb-3 font-medium">Assigned Mentor</th>
                <th className="pb-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id} className="border-b dark:border-gray-800/50 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                  <td className="py-4 font-medium dark:text-white">{u.name}</td>
                  <td className="py-4 text-gray-600 dark:text-gray-400 text-sm">{u.email}</td>
                  <td className="py-4">
                    {editingUserId === u.id ? (
                      <select 
                        value={editRole} 
                        onChange={(e) => setEditRole(e.target.value)}
                        className="input-field py-1 px-2 text-sm"
                      >
                        <option value="STUDENT">STUDENT</option>
                        <option value="MENTOR">MENTOR</option>
                        <option value="HOD">HOD</option>
                        <option value="WARDEN">WARDEN</option>
                        <option value="SECURITY">SECURITY</option>
                        <option value="ADMIN">ADMIN</option>
                      </select>
                    ) : (
                      <span className={`px-2 py-1 rounded-full text-xs font-semibold
                        ${u.role === 'ADMIN' ? 'bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100' :
                          u.role === 'MENTOR' ? 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300' :
                          u.role === 'HOD' ? 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300' :
                          u.role === 'WARDEN' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' :
                          u.role === 'SECURITY' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' :
                          'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                        }`}
                      >
                        {u.role}
                      </span>
                    )}
                  </td>
                  <td className="py-4 text-gray-600 dark:text-gray-400 text-sm whitespace-nowrap">
                    {u.date_of_birth ? new Date(u.date_of_birth).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                  </td>
                  <td className="py-4 text-gray-600 dark:text-gray-400 text-sm">
                    <div>{u.phone_number || '—'}</div>
                    {u.parent_mobile_1 && (
                      <div className="text-xs text-gray-400 dark:text-gray-500">
                        Parent: {u.parent_mobile_1}{u.parent_mobile_2 ? ` / ${u.parent_mobile_2}` : ''}
                      </div>
                    )}
                  </td>
                  <td className="py-4 text-gray-600 dark:text-gray-400 text-sm">
                    {u.department ? u.department : u.block ? `Block ${u.block}` : '-'}
                  </td>
                  <td className="py-4 text-gray-600 dark:text-gray-400 text-sm">
                    {editingUserId === u.id && editRole === 'STUDENT' ? (
                      <select
                        value={editMentorId}
                        onChange={(e) => setEditMentorId(e.target.value)}
                        className="input-field py-1 px-2 text-sm"
                      >
                        <option value="">Unassigned</option>
                        {users
                          .filter((m) => m.role === 'MENTOR')
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} ({m.department || 'General'})
                            </option>
                          ))}
                      </select>
                    ) : u.role === 'STUDENT' ? (
                      users.find((m) => m.id === u.mentor_id)?.name || 'Unassigned'
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-4 text-right">
                    {u.id === user.id ? (
                      <span className="text-xs font-medium text-gray-400 dark:text-gray-500">Current account</span>
                    ) : editingUserId === u.id ? (
                      <div className="flex justify-end gap-2">
                        <button onClick={() => handleUpdateRole(u.id)} className="p-1 text-green-600 hover:bg-green-50 rounded">
                          <CheckCircle size={18} />
                        </button>
                        <button onClick={() => setEditingUserId(null)} className="p-1 text-red-600 hover:bg-red-50 rounded">
                          <XCircle size={18} />
                        </button>
                      </div>
                    ) : (
                      <div className="flex justify-end gap-1">
                        <button 
                          onClick={() => { setEditingUserId(u.id); setEditRole(u.role); setEditMentorId(u.mentor_id || ''); }} 
                          className="p-1 text-gray-400 hover:text-primary-600 transition-colors"
                          title="Edit user"
                        >
                          <Edit2 size={18} />
                        </button>
                        <button
                          onClick={() => setConfirmDeleteUser(u)}
                          className="p-1 text-gray-400 hover:text-red-600 transition-colors"
                          title="Delete user"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan="8" className="py-8 text-center text-gray-500">No users found in the system.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </motion.div>

      <AccountManagementPanel />
        </>
      )}

      {confirmDeleteUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-semibold text-zinc-900 dark:text-white">
              Delete User Account
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Are you sure you want to permanently delete{' '}
              <span className="font-semibold text-zinc-900 dark:text-white">{confirmDeleteUser.name}</span>{' '}
              ({confirmDeleteUser.email}, {confirmDeleteUser.role})? This will also remove their gate passes and notifications and cannot be undone.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteUser(null)}
                disabled={deletingUserId === confirmDeleteUser.id}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-gray-300 dark:border-zinc-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteUser}
                disabled={deletingUserId === confirmDeleteUser.id}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {deletingUserId === confirmDeleteUser.id ? 'Deleting...' : 'Delete User'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
