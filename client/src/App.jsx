import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useEffect, lazy, Suspense } from 'react';
import useAuthStore from './store/useAuthStore';
import useNotificationStore from './store/useNotificationStore';
import Login from './pages/Auth/Login';
import DashboardLayout from './layouts/DashboardLayout';
import ToastContainer from './components/ui/ToastContainer';
import ErrorBoundary from './components/ui/ErrorBoundary';
import { AppShellSkeleton } from './components/ui/SkeletonLoader';

const Register = lazy(() => import('./pages/Auth/Register'));
const ForgotPassword = lazy(() => import('./pages/Auth/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/Auth/ResetPassword'));
const ForcePasswordChange = lazy(() => import('./pages/Auth/ForcePasswordChange'));
const StudentDashboard = lazy(() => import('./pages/Student/Dashboard'));
const MentorDashboard = lazy(() => import('./pages/Mentor/Dashboard'));
const HodDashboard = lazy(() => import('./pages/HOD/Dashboard'));
const WardenDashboard = lazy(() => import('./pages/Warden/Dashboard'));
const SecurityDashboard = lazy(() => import('./pages/Security/Dashboard'));
const AdminDashboard = lazy(() => import('./pages/Admin/Dashboard'));
const Settings = lazy(() => import('./pages/Settings/Settings'));
const Notifications = lazy(() => import('./pages/Notifications/Notifications'));

const ProtectedRoute = ({ children, allowedRoles }) => {
  const { isAuthenticated, user, authStatus } = useAuthStore();

  // Stage 1: Auth verification in progress — never render incomplete/unauthorized content
  if (authStatus === 'verifying' || (isAuthenticated && !user)) {
    return <AppShellSkeleton />;
  }

  if (!isAuthenticated || authStatus === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }

  if (user?.must_change_password) {
    return <Navigate to="/force-password-change" replace />;
  }

  // Stage 2: Role & permission resolution
  if (allowedRoles && user && !allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return children;
};

const UnauthorizedView = () => (
  <div className="min-h-[60vh] flex items-center justify-center p-6">
    <div className="glass-card max-w-md w-full p-8 text-center space-y-3">
      <h2 className="text-xl font-bold text-zinc-900 dark:text-white">Access Restricted</h2>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        Your role does not have permission to view this page.
      </p>
      <a href="/" className="btn-primary inline-block text-sm mt-2">
        Return to Dashboard
      </a>
    </div>
  </div>
);

const DashboardRouter = () => {
  const { user } = useAuthStore();
  switch (user?.role) {
    case 'STUDENT':
      return <StudentDashboard />;
    case 'MENTOR':
      return <MentorDashboard />;
    case 'HOD':
      return <HodDashboard />;
    case 'WARDEN':
      return <WardenDashboard />;
    case 'SECURITY':
      return <SecurityDashboard />;
    case 'ADMIN':
      return <AdminDashboard />;
    default:
      return <Navigate to="/unauthorized" replace />;
  }
};

function App() {
  const { token, user, authStatus, setUser, logout } = useAuthStore();
  const { connectSocket, disconnectSocket, setNotifications } = useNotificationStore();

  // Stage 1 & 2: Theme init + sequential token verification & role resolution
  useEffect(() => {
    if (
      localStorage.getItem('theme') === 'dark' ||
      (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)
    ) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }

    const fetchUser = async () => {
      if (!token) return;
      try {
        const res = await fetch(`${import.meta.env.VITE_API_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
        } else if (res.status === 401 || res.status === 403) {
          logout();
        }
      } catch (err) {
        // When offline at the gate, keep valid non-expired JWT sessions alive so cached QR passes remain viewable
        try {
          const base64Url = token.split('.')[1];
          const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
          const payload = JSON.parse(atob(base64));
          if (payload?.userId && payload?.role && (!payload.exp || payload.exp * 1000 > Date.now())) {
            setUser({ id: payload.userId, ...payload });
            return;
          }
        } catch {
          // Malformed token falls through to logout
        }
        console.error('Auth verification failed:', err);
        logout();
      }
    };

    if (token && !user) {
      fetchUser();
    }
  }, [token, user, setUser, logout]);

  // Stage 4: Secondary notifications & socket connection ONLY after auth + role resolution
  useEffect(() => {
    if (authStatus !== 'authenticated' || !token || !user) return;

    connectSocket(token);

    const fetchNotifications = async () => {
      try {
        const res = await fetch(`${import.meta.env.VITE_API_URL}/api/auth/notifications`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setNotifications(data.notifications);
        }
      } catch (error) {
        console.error('Failed to fetch notifications', error);
      }
    };
    fetchNotifications();

    return () => {
      disconnectSocket();
    };
  }, [authStatus, token, user, connectSocket, disconnectSocket, setNotifications]);

  return (
    <Router>
      <div className="min-h-screen font-sans">
        <ToastContainer />
        <ErrorBoundary>
          <Suspense fallback={<AppShellSkeleton />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password/:token" element={<ResetPassword />} />
            <Route path="/force-password-change" element={<ForcePasswordChange />} />

            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route
                index
                element={
                  <ErrorBoundary>
                    <DashboardRouter />
                  </ErrorBoundary>
                }
              />
              <Route
                path="requests"
                element={
                  <ProtectedRoute allowedRoles={['STUDENT']}>
                    <ErrorBoundary>
                      <DashboardRouter />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="approvals"
                element={
                  <ProtectedRoute allowedRoles={['MENTOR', 'HOD', 'WARDEN']}>
                    <ErrorBoundary>
                      <DashboardRouter />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="notifications"
                element={
                  <ErrorBoundary>
                    <Notifications />
                  </ErrorBoundary>
                }
              />
              <Route
                path="settings"
                element={
                  <ErrorBoundary>
                    <Settings />
                  </ErrorBoundary>
                }
              />
              <Route path="unauthorized" element={<UnauthorizedView />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
          </Suspense>
        </ErrorBoundary>
      </div>
    </Router>
  );
}

export default App;
