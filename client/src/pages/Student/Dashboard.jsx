import { useState, useEffect } from 'react';

import { motion } from 'framer-motion';
import { Plus, Clock, CheckCircle, XCircle, FileText, QrCode } from 'lucide-react';
import useAuthStore from '../../store/useAuthStore';
import NewPassModal from './NewPassModal';
import QrModal from './QrModal';
import ExportControls from '../../components/ui/ExportControls';
import { DashboardSkeleton } from '../../components/ui/SkeletonLoader';

const StudentDashboard = () => {
  const [passes, setPasses] = useState([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedPassForQr, setSelectedPassForQr] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const { token } = useAuthStore();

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

  const fetchPassesForModal = async () => {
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

  const getStatusColor = (status) => {
    switch (status) {
      case 'APPROVED': return 'text-emerald-700 bg-emerald-500/10 border-emerald-500/20 dark:text-emerald-400';
      case 'EXITED': return 'text-teal-700 bg-teal-500/10 border-teal-500/20 dark:text-teal-400';
      case 'RETURNED': return 'text-zinc-700 bg-zinc-500/10 border-zinc-500/20 dark:text-zinc-300';
      case 'REJECTED': return 'text-red-600 bg-red-500/10 border-red-500/20 dark:text-red-400';
      case 'OVERDUE': return 'text-rose-700 bg-rose-500/10 border-rose-500/30 dark:text-rose-400';
      case 'EXPIRED': return 'text-zinc-500 bg-zinc-500/10 border-zinc-500/20 dark:text-zinc-400';
      default: return 'text-amber-700 bg-amber-500/10 border-amber-500/20 dark:text-amber-400';
    }
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'APPROVED':
      case 'RETURNED':
        return <CheckCircle size={15} className="mr-1" />;
      case 'REJECTED':
      case 'EXPIRED':
      case 'OVERDUE':
        return <XCircle size={15} className="mr-1" />;
      default:
        return <Clock size={15} className="mr-1" />;
    }
  };

  const formatStatus = (status) => {
    if (status === 'EXITED') return 'Checked Out';
    if (status === 'PENDING_MENTOR') return 'Pending Mentor';
    if (status === 'PENDING_HOD') return 'Pending HOD';
    if (status === 'PENDING_WARDEN') return 'Pending Warden';
    return status.charAt(0) + status.slice(1).toLowerCase();
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold dark:text-white">My Gate Passes</h2>
          <p className="text-gray-500 dark:text-gray-400">Track and manage your leave requests</p>
        </div>
        <motion.button 
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => setIsModalOpen(true)}
          className="btn-primary flex items-center shadow-lg shadow-primary-500/30"
        >
          <Plus size={20} className="mr-2" />
          New Request
        </motion.button>
      </div>

      {/* Tabs */}
      <div className="flex space-x-4 border-b border-gray-200 dark:border-gray-700 mb-6">
        <button
          onClick={() => setActiveTab('overview')}
          className={`pb-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'overview'
              ? 'border-primary-600 text-primary-600 dark:text-primary-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300'
          }`}
        >
          Overview
        </button>
        <button
          onClick={() => setActiveTab('history')}
          className={`pb-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'history'
              ? 'border-primary-600 text-primary-600 dark:text-primary-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300'
          }`}
        >
          History Portal
        </button>
      </div>

      {activeTab === 'overview' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="glass-card p-6 border-l-4 border-l-primary-500">
            <h3 className="text-gray-500 dark:text-gray-400 text-sm font-medium">Total Requests</h3>
            <p className="text-3xl font-bold text-gray-900 dark:text-white mt-2">{passes.length}</p>
          </div>
          <div className="glass-card p-6 border-l-4 border-l-yellow-500">
            <h3 className="text-gray-500 dark:text-gray-400 text-sm font-medium">Pending</h3>
            <p className="text-3xl font-bold text-gray-900 dark:text-white mt-2">
              {passes.filter(p => p.status.includes('PENDING')).length}
            </p>
          </div>
          <div className="glass-card p-6 border-l-4 border-l-green-500">
            <h3 className="text-gray-500 dark:text-gray-400 text-sm font-medium">Approved</h3>
            <p className="text-3xl font-bold text-gray-900 dark:text-white mt-2">
              {passes.filter(p => p.status === 'APPROVED').length}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4 mt-6">
          <ExportControls />
          <div className="glass-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 dark:bg-dark-card/80 border-b border-gray-200 dark:border-gray-800">
                  <th className="p-4 text-sm font-semibold text-zinc-600 dark:text-zinc-300">Reason</th>
                  <th className="p-4 text-sm font-semibold text-zinc-600 dark:text-zinc-300">Out Time</th>
                  <th className="p-4 text-sm font-semibold text-zinc-600 dark:text-zinc-300">Expected In</th>
                  <th className="p-4 text-sm font-semibold text-zinc-600 dark:text-zinc-300">Status</th>
                  <th className="p-4 text-sm font-semibold text-zinc-600 dark:text-zinc-300">Document</th>
                  <th className="p-4 text-sm font-semibold text-zinc-600 dark:text-zinc-300 text-right">Gate Pass</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {passes.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="p-8 text-center text-gray-500 dark:text-gray-400">
                      No gate passes found. Create a new request to get started.
                    </td>
                  </tr>
                ) : (
                  passes.map((pass) => (
                    <tr key={pass.id} className="hover:bg-gray-50/50 dark:hover:bg-gray-800/30 transition-colors">
                      <td className="p-4 text-sm text-zinc-900 dark:text-zinc-200 font-medium">
                        <div>{pass.reason}</div>
                        {pass.status === 'REJECTED' && pass.rejection_reason && (
                          <p className="text-xs text-red-500 mt-1 font-normal">
                            Rejection reason: {pass.rejection_reason}
                          </p>
                        )}
                      </td>
                      <td className="p-4 text-sm text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                        {new Date(pass.out_date).toLocaleString()}
                      </td>
                      <td className="p-4 text-sm text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                        {new Date(pass.return_date).toLocaleString()}
                      </td>
                      <td className="p-4 text-sm">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border ${getStatusColor(pass.status)}`}>
                          {getStatusIcon(pass.status)}
                          {formatStatus(pass.status)}
                        </span>
                      </td>
                      <td className="p-4 text-sm text-gray-600 dark:text-gray-400">
                        {pass.document_url ? (
                          <a href={(pass.document_url?.startsWith('http') ? pass.document_url : `${import.meta.env.VITE_API_URL || 'http://localhost:5000'}${pass.document_url}`)} target="_blank" rel="noopener noreferrer" className="text-primary-500 hover:text-primary-600 flex items-center">
                            <FileText size={16} className="mr-1" /> View
                          </a>
                        ) : (
                          <span className="text-gray-400">None</span>
                        )}
                      </td>
                      <td className="p-4 text-sm text-right">
                        {pass.status === 'APPROVED' && (
                          <button 
                            onClick={() => setSelectedPassForQr(pass)}
                            className="inline-flex items-center px-3 py-1.5 bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 rounded-lg hover:bg-primary-200 dark:hover:bg-primary-900/50 transition-colors font-medium"
                          >
                            <QrCode size={16} className="mr-1.5" /> Show QR
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      )}

      <NewPassModal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        onSuccess={fetchPassesForModal} 
      />
      
      <QrModal 
        isOpen={!!selectedPassForQr}
        onClose={() => setSelectedPassForQr(null)}
        pass={selectedPassForQr}
      />
    </div>
  );
};

export default StudentDashboard;
