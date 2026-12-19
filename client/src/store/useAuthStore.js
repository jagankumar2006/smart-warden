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
    localStorage.removeItem('token');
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
