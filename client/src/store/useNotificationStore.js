import { create } from 'zustand';
import { io } from 'socket.io-client';
import useToastStore from './useToastStore';

const URL = import.meta.env.VITE_API_URL?.replace('/api', '');

const showDeviceNotification = async (title, message) => {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      if (reg) {
        await reg.showNotification(title || 'Smart Warden', {
          body: message || '',
          icon: '/favicon.png',
          badge: '/favicon.png',
        });
        return;
      }
    }
    new Notification(title || 'Smart Warden', { body: message || '', icon: '/favicon.png' });
  } catch {
    // Graceful fallback if OS blocks notification display
  }
};

const useNotificationStore = create((set, get) => ({
  socket: null,
  notifications: [],
  unreadCount: 0,

  connectSocket: (token) => {
    const currentSocket = get().socket;
    if (currentSocket || !token || !URL) return;

    const newSocket = io(URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    newSocket.on('notification', (data) => {
      set((state) => {
        const newNotifications = [data, ...state.notifications];
        return {
          notifications: newNotifications,
          unreadCount: state.unreadCount + 1,
        };
      });
      useToastStore.getState().addToast(data.message || data.title, 'info');
      showDeviceNotification(data.title, data.message);
    });

    set({ socket: newSocket });
  },

  disconnectSocket: () => {
    const { socket } = get();
    if (socket) {
      socket.disconnect();
      set({ socket: null, notifications: [], unreadCount: 0 });
    }
  },

  setNotifications: (notifications) => {
    const unreadCount = notifications.filter((n) => !n.is_read).length;
    set({ notifications, unreadCount });
  },

  markAsRead: async (id, token) => {
    set((state) => {
      const updated = state.notifications.map((n) => (n.id === id ? { ...n, is_read: true } : n));
      return { notifications: updated, unreadCount: updated.filter((n) => !n.is_read).length };
    });
    if (token && import.meta.env.VITE_API_URL) {
      fetch(`${import.meta.env.VITE_API_URL}/api/auth/notifications/${id}/read`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  },

  markAllAsRead: async (token) => {
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, is_read: true })),
      unreadCount: 0,
    }));
    if (token && import.meta.env.VITE_API_URL) {
      fetch(`${import.meta.env.VITE_API_URL}/api/auth/notifications/read-all`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  },
}));

export default useNotificationStore;
