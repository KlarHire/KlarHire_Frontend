import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import Navbar from './components/Navbar';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import SessionHistory from './pages/SessionHistory';
import SessionDetails from './pages/SessionDetails';
import NewSession from './pages/NewSession';
import LiveSession from './pages/LiveSession';
import SessionReport from './pages/SessionReport';
import './index.css';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading-spinner"><div className="spinner"></div></div>;
  return user ? children : <Navigate to="/login" />;
}

function AppRoutes() {
  const { user } = useAuth();

  return (
    <>
      {user && <Navbar />}
      <div className={user ? 'main-content' : ''}>
        <Routes>
          <Route path="/login" element={user ? <Navigate to="/" /> : <Login />} />
          <Route path="/register" element={user ? <Navigate to="/" /> : <Register />} />
          <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/history" element={<ProtectedRoute><SessionHistory /></ProtectedRoute>} />
          <Route path="/new-session" element={<ProtectedRoute><NewSession /></ProtectedRoute>} />
          <Route path="/session/:id/details" element={<ProtectedRoute><SessionDetails /></ProtectedRoute>} />
          <Route path="/session/:id/live" element={<ProtectedRoute><LiveSession /></ProtectedRoute>} />
          <Route path="/session/:id/report" element={<ProtectedRoute><SessionReport /></ProtectedRoute>} />
        </Routes>
      </div>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
        <Toaster
          position="top-right"
          toastOptions={{
            style: { background: '#1a1a2e', color: '#e8e8f0', border: '1px solid #2a2a45' },
          }}
        />
      </AuthProvider>
    </BrowserRouter>
  );
}
