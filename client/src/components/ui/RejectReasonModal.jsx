import { useState } from 'react';
import { X, AlertCircle } from 'lucide-react';

const RejectReasonModal = ({ isOpen, onClose, onConfirm, loading = false, studentName = '' }) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (reason.trim().length < 3) {
      setError('Please enter a rejection reason (at least 3 characters).');
      return;
    }
    setError('');
    onConfirm(reason.trim());
    setReason('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-dark-card w-full max-w-md rounded-xl border border-zinc-200 dark:border-dark-border shadow-xl overflow-hidden"
      >
        <div className="p-4 border-b border-zinc-100 dark:border-dark-border flex justify-between items-center">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-2">
            <AlertCircle size={18} className="text-red-500" />
            Reject Outpass Request
          </h4>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-3">
          {studentName && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Providing rejection reason for <span className="font-semibold text-zinc-800 dark:text-zinc-200">{studentName}</span>:
            </p>
          )}
          <textarea
            required
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="State clearly why this outpass is being rejected..."
            className="input-field text-sm"
          />
          {error && <p className="text-xs text-red-500">{error}</p>}
        </div>

        <div className="p-4 border-t border-zinc-100 dark:border-dark-border flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary text-sm">
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium transition-colors"
          >
            {loading ? 'Rejecting...' : 'Confirm Rejection'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default RejectReasonModal;
