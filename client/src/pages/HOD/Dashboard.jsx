import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Check, X, FileText, User } from 'lucide-react';
import useAuthStore from '../../store/useAuthStore';
import RejectReasonModal from '../../components/ui/RejectReasonModal';
import ExportControls from '../../components/ui/ExportControls';
import AccountManagementPanel from '../../components/ui/AccountManagementPanel';
import { DashboardSkeleton } from '../../components/ui/SkeletonLoader';

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';

const HodDashboard = () => {
  const [passes, setPasses] = useState([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingId, setLoadingId] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const { token, user } = useAuthStore();
  const location = useLocation();

  useEffect(() => {
    const fetchPasses = async () => {
      try {
        const res = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:5000'}/api/gatepass`, {
          headers: { Authorization: `Bearer ${token}` }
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
    fetchPasses();
  }, [token]);

  if (initialLoading) return <DashboardSkeleton />;

  const fetchPassesAfterAction = async () => {
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:5000'}/api/gatepass`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setPasses(data.gatePasses);
      }
    } catch (error) {
      console.error('Error fetching passes:', error);
    }
  };

  const handleAction = async (id, action, reason = '') => {
    setLoadingId(id);
    try {
      const status = action === 'approve' ? 'PENDING_WARDEN' : 'REJECTED';
      const body = { status };
      if (reason) body.rejection_reason = reason;

      const res = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:5000'}/api/gatepass/${id}/status`, {
        method: 'PATCH',
        headers: { 
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        fetchPassesAfterAction(); // refresh list
      }
    } catch (error) {
      console.error('Error updating pass:', error);
    } finally {
      setLoadingId(null);
    }
  };

  const pendingPasses = passes.filter(p => p.status === 'PENDING_HOD');
  const historyPasses = passes.filter(p => p.status !== 'PENDING_HOD');

  // Analytics Data Preparation
  const statusCounts = passes.reduce((acc, pass) => {
    acc[pass.status] = (acc[pass.status] || 0) + 1;
    return acc;
  }, {});

  const pieData = [
    { name: 'Pending', value: (statusCounts['PENDING_HOD'] || 0) + (statusCounts['PENDING_WARDEN'] || 0) },
    { name: 'Approved', value: (statusCounts['APPROVED'] || 0) + (statusCounts['EXITED'] || 0) },
    { name: 'Rejected', value: statusCounts['REJECTED'] || 0 },
  ];
  const COLORS = ['#F59E0B', '#10B981', '#EF4444'];

  const recentDays = Array.from({length: 5}, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (4 - i));
    return d.toISOString().split('T')[0];
  });

  const barData = recentDays.map(date => {
    const dayPasses = passes.filter(p => p.created_at && p.created_at.startsWith(date));
    return {
      date: new Date(date).toLocaleDateString('en-US', { weekday: 'short' }),
      requests: dayPasses.length
    };
  });

  return (
    <div className="space-y-10">
      <div>
        <h2 className="text-2xl font-bold dark:text-white">Department Dashboard</h2>
        <p className="text-gray-500 dark:text-gray-400">Overview and analytics for {user?.department || 'your department'}</p>
      </div>

      {location.pathname === '/' ? (
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="glass-card p-6 border-l-4 border-l-primary-500">
              <h3 className="text-gray-500 dark:text-gray-400 text-sm font-medium">Total Processed</h3>
              <p className="text-3xl font-bold text-gray-900 dark:text-white mt-2">{historyPasses.length}</p>
            </div>
            <div className="glass-card p-6 border-l-4 border-l-yellow-500">
              <h3 className="text-gray-500 dark:text-gray-400 text-sm font-medium">Action Required</h3>
              <p className="text-3xl font-bold text-gray-900 dark:text-white mt-2">{pendingPasses.length}</p>
            </div>
          </div>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Bar Chart */}
            <div className="glass-card p-6">
              <h3 className="text-lg font-bold dark:text-white mb-6">Requests (Last 5 Days)</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#374151" opacity={0.2} />
                    <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{fill: '#6B7280'}} />
                    <YAxis axisLine={false} tickLine={false} tick={{fill: '#6B7280'}} allowDecimals={false} />
                    <Tooltip cursor={{fill: 'rgba(0,0,0,0.05)'}} contentStyle={{borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)'}} />
                    <Bar dataKey="requests" fill="#0d9488" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Pie Chart */}
            <div className="glass-card p-6">
              <h3 className="text-lg font-bold dark:text-white mb-6">Overall Distribution</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {pieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)'}} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex justify-center space-x-6 mt-4">
                  {pieData.map((entry, index) => (
                    <div key={entry.name} className="flex items-center text-sm text-gray-600 dark:text-gray-400">
                      <span className="w-3 h-3 rounded-full mr-2" style={{ backgroundColor: COLORS[index] }}></span>
                      {entry.name}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <AccountManagementPanel />
        </div>
      ) : (
        <>
          <ExportControls />
          <div>
            <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300 mb-4">Requires Action</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {pendingPasses.length === 0 ? (
                <div className="col-span-full p-8 text-center glass-card">
                  <p className="text-gray-500 dark:text-gray-400">No pending requests at the moment.</p>
                </div>
              ) : (
                pendingPasses.map((pass) => (
                  <motion.div key={pass.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass-card p-6 flex flex-col">
                    <div className="flex justify-between items-start mb-4">
                      <div className="flex items-center space-x-3">
                        <div className="w-10 h-10 rounded-full bg-primary-100 dark:bg-primary-900/50 flex items-center justify-center text-primary-600 dark:text-primary-400 overflow-hidden">
                        {pass.student.profile_image ? (
                          <img src={(pass.student.profile_image?.startsWith('http') ? pass.student.profile_image : `${import.meta.env.VITE_API_URL || 'http://localhost:5000'}${pass.student.profile_image}`)} alt="Profile" className="w-full h-full object-cover" />
                        ) : (
                          <User size={20} />
                        )}
                      </div>
                        <div>
                          <h3 className="font-bold text-gray-900 dark:text-white">{pass.student.name}</h3>
                          <p className="text-sm text-gray-500 dark:text-gray-400">Block {pass.student.hostel_block}</p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 text-xs font-semibold bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-500 rounded-full">
                        Action Required
                      </span>
                    </div>
                    
                    <div className="space-y-3 flex-1">
                      <div>
                        <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold uppercase">Reason</p>
                        <p className="text-sm text-gray-800 dark:text-gray-200 mt-1">{pass.reason}</p>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-gray-50 dark:bg-gray-800/50 p-2 rounded-lg">
                          <p className="text-xs text-gray-500 dark:text-gray-400">Out</p>
                          <p className="text-sm font-medium dark:text-gray-200">{new Date(pass.out_date).toLocaleString()}</p>
                        </div>
                        <div className="bg-gray-50 dark:bg-gray-800/50 p-2 rounded-lg">
                          <p className="text-xs text-gray-500 dark:text-gray-400">Return</p>
                          <p className="text-sm font-medium dark:text-gray-200">{new Date(pass.return_date).toLocaleString()}</p>
                        </div>
                      </div>
                      {pass.document_url && (
                        <a href={(pass.document_url?.startsWith('http') ? pass.document_url : `${import.meta.env.VITE_API_URL || 'http://localhost:5000'}${pass.document_url}`)} target="_blank" rel="noopener noreferrer" className="flex items-center text-sm text-primary-500 hover:text-primary-600">
                          <FileText size={16} className="mr-1" /> View Attached Document
                        </a>
                      )}
                    </div>

                    <div className="mt-6 flex space-x-3 pt-4 border-t border-gray-100 dark:border-gray-800">
                      <button disabled={loadingId === pass.id} onClick={() => setRejectTarget(pass)} className="flex-1 flex items-center justify-center py-2 bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40 rounded-xl font-medium transition-colors">
                        <X size={18} className="mr-1" /> Reject
                      </button>
                      <button disabled={loadingId === pass.id} onClick={() => handleAction(pass.id, 'approve')} className="flex-1 flex items-center justify-center py-2 bg-green-500 text-white hover:bg-green-600 rounded-xl font-medium transition-colors shadow-lg shadow-green-500/20">
                        <Check size={18} className="mr-1" /> Approve
                      </button>
                    </div>
                  </motion.div>
                ))
              )}
            </div>
          </div>

          {historyPasses.length > 0 && (
            <div>
              <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300 mb-4">Past Actions</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {historyPasses.map((pass) => (
                  <div key={pass.id} className="glass-card p-6 flex flex-col opacity-75">
                    <div className="flex justify-between items-start mb-4">
                      <div className="flex items-center space-x-3">
                        <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-500 overflow-hidden">
                        {pass.student.profile_image ? (
                          <img src={(pass.student.profile_image?.startsWith('http') ? pass.student.profile_image : `${import.meta.env.VITE_API_URL || 'http://localhost:5000'}${pass.student.profile_image}`)} alt="Profile" className="w-full h-full object-cover" />
                        ) : (
                          <User size={20} />
                        )}
                      </div>
                        <div>
                          <h3 className="font-bold text-gray-900 dark:text-white">{pass.student.name}</h3>
                          <p className="text-sm text-gray-500">Block {pass.student.hostel_block}</p>
                        </div>
                      </div>
                      <span className={`px-2.5 py-1 text-xs font-semibold rounded-full ${pass.status === 'REJECTED' ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-600'}`}>
                        {pass.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="space-y-3">
                      <p className="text-sm text-gray-800 dark:text-gray-300"><span className="text-gray-500 font-semibold uppercase text-xs">Reason:</span> {pass.reason}</p>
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
        onConfirm={async (reason) => {
          await handleAction(rejectTarget.id, 'reject', reason);
          setRejectTarget(null);
        }}
      />
    </div>
  );
};

export default HodDashboard;
