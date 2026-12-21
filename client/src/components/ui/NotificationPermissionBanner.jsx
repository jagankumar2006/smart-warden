import { useState } from 'react';
import { BellRing, X, CheckCircle2, BellOff } from 'lucide-react';
import useAuthStore from '../../store/useAuthStore';
import useToastStore from '../../store/useToastStore';

const ROLE_EXPLANATIONS = {
  STUDENT: 'Receive instant alerts when your outpass is approved, rejected, or checked at the gate.',
  MENTOR: 'Get notified immediately when an assigned student submits a new outpass request.',
  HOD: 'Receive alerts when mentor-approved department requests await your review.',
  WARDEN: 'Get notified when hostel block outpasses require your final approval.',
  SECURITY: 'Optional alerts when new outpasses are approved for gate verification.',
  ADMIN: 'Receive administrative and security audit alerts for Karpagam Institute of Technology.',
};

const NotificationPermissionBanner = () => {
  const { user, token } = useAuthStore();
  const { addToast } = useToastStore();

  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [permission, setPermission] = useState(supported ? Notification.permission : 'unsupported');
  const [dismissed, setDismissed] = useState(
    () => localStorage.getItem('notif_banner_dismissed') === 'true'
  );
  const [requesting, setRequesting] = useState(false);

  if (!user || !supported || permission === 'granted' || dismissed) return null;

  const handleEnable = async () => {
    setRequesting(true);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);

      if (result === 'granted') {
        if ('serviceWorker' in navigator) {
          await navigator.serviceWorker.register('/sw.js').catch(() => null);
        }
        let deviceToken = localStorage.getItem('sw_device_token');
        if (!deviceToken) {
          deviceToken = `web-${crypto.randomUUID()}`;
          localStorage.setItem('sw_device_token', deviceToken);
        }

        await fetch(`${import.meta.env.VITE_API_URL}/api/auth/device-tokens`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ token: deviceToken, platform: 'web' }),
        });

        addToast('Device notifications enabled', 'success');
      } else {
        addToast('Notifications blocked—core app features continue to work normally.', 'info');
      }
    } catch {
      addToast('Could not enable device notifications', 'warning');
    } finally {
      setRequesting(false);
    }
  };

  const handleDismiss = () => {
    localStorage.setItem('notif_banner_dismissed', 'true');
    setDismissed(true);
  };

  return (
    <div className="mb-6 p-4 rounded-xl bg-white dark:bg-dark-card border border-zinc-200 dark:border-dark-border shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-primary-600/10 text-primary-600 dark:text-primary-400 flex items-center justify-center shrink-0 mt-0.5">
          {permission === 'denied' ? <BellOff size={18} /> : <BellRing size={18} />}
        </div>
        <div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-white">
            {permission === 'denied' ? 'Device Notifications Blocked' : 'Enable Device Notifications'}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {permission === 'denied'
              ? 'Browser notifications are currently denied. You can still view all updates in the Notifications tab.'
              : ROLE_EXPLANATIONS[user.role] || 'Stay updated with real-time outpass alerts.'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 self-end sm:self-center">
        {permission === 'default' && (
          <button
            type="button"
            onClick={handleEnable}
            disabled={requesting}
            className="btn-primary text-xs py-1.5 px-3 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <CheckCircle2 size={14} />
            {requesting ? 'Enabling...' : 'Enable Notifications'}
          </button>
        )}
        <button
          type="button"
          onClick={handleDismiss}
          className="p-1.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
          aria-label="Dismiss"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
};

export default NotificationPermissionBanner;
