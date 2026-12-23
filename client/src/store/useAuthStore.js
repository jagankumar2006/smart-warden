import { create } from 'zustand';

const initialToken = localStorage.getItem('token') || null;

const useAuthStore = create((set) => ({
  user: null,
  token: initialToken,
  isAuthenticated: Boolean(initialToken),
  authStatus: initialToken ? 'verifying' : 'unauthenticated', // 'verifying' | 'authenticated' | 'unauthenticated'

  login: (userData, token) => {
    localStorage.setItem('token', token);
    set({
      user: userData,
      token,
      isAuthenticated: true,
      authStatus: 'authenticated',
    });
  },

  logout: () => {
    const currentToken = localStorage.getItem('token');
    const deviceToken = localStorage.getItem('sw_device_token');
    if (currentToken && deviceToken && import.meta.env.VITE_API_URL) {
      fetch(`${import.meta.env.VITE_API_URL}/api/auth/device-tokens`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${currentToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ token: deviceToken }),
      }).catch(() => {});
    }
    localStorage.removeItem('token');
    localStorage.removeItem('notif_banner_dismissed');
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('sw_cached_qr_passes_'))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      // Ignore storage errors
    }
    set({
      user: null,
      token: null,
      isAuthenticated: false,
      authStatus: 'unauthenticated',
    });
  },

  setUser: (userData) =>
    set({
      user: userData,
      isAuthenticated: Boolean(userData),
      authStatus: userData ? 'authenticated' : 'unauthenticated',
    }),
}));

export default useAuthStore;
