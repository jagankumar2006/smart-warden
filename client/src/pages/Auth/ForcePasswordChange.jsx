import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, ShieldAlert, LogOut } from 'lucide-react';
import useAuthStore from '../../store/useAuthStore';
import useToastStore from '../../store/useToastStore';
import CollegeBranding from '../../components/ui/CollegeBranding';

const ForcePasswordChange = () => {
  const { user, token, isAuthenticated, authStatus, setUser, logout } = useAuthStore();
  const { addToast } = useToastStore();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAuthenticated || authStatus === 'unauthenticated') {
      navigate('/login', { replace: true });
    } else if (user && !user.must_change_password) {
      navigate('/', { replace: true });
    }
  }, [isAuthenticated, authStatus, user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword === 'password123') {
      setError('Please choose a new password different from the default temporary password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/auth/password`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok) {
        setUser({ ...user, must_change_password: false });
        addToast('Password updated! Welcome to Smart Warden.', 'success');
        navigate('/', { replace: true });
      } else {
        setError(data?.message || 'Failed to update password');
      }
    } catch {
      setError('Network error while updating password');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-dark-bg flex items-center justify-center p-4">
      <div className="max-w-md w-full glass-card p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <ShieldAlert size={28} />
          </div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-white">Password Change Required</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Your account was provisioned with a temporary password. Set a personal password to continue.
          </p>
          <CollegeBranding centered />
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
              Temporary / Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="input-field text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
              New Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="input-field text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="input-field text-sm"
            />
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5 text-sm inline-flex items-center justify-center gap-2">
            <KeyRound size={16} />
            {submitting ? 'Updating Password...' : 'Update Password & Continue'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/login');
          }}
          className="w-full text-xs text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 inline-flex items-center justify-center gap-1.5"
        >
          <LogOut size={14} /> Sign out
        </button>
      </div>
    </div>
  );
};

export default ForcePasswordChange;
