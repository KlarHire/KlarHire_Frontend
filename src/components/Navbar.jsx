import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { LogOut, LayoutDashboard, PlusCircle, History } from 'lucide-react';

export default function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();

  return (
    <nav className="navbar">
      <Link to="/" className="navbar-brand">
        <div className="logo-icon">🎯</div>
        TalentCourt
      </Link>

      <div className="navbar-nav">
        <Link to="/" className={location.pathname === '/' ? 'active' : ''}>
          <LayoutDashboard size={16} style={{ marginRight: 4, verticalAlign: 'middle' }} />
          Dashboard
        </Link>
        <Link to="/history" className={location.pathname.startsWith('/history') ? 'active' : ''}>
          <History size={16} style={{ marginRight: 4, verticalAlign: 'middle' }} />
          History
        </Link>
        <Link to="/new-session" className={location.pathname === '/new-session' ? 'active' : ''}>
          <PlusCircle size={16} style={{ marginRight: 4, verticalAlign: 'middle' }} />
          New Session
        </Link>
      </div>

      <div className="navbar-user">
        <span className="user-name">{user?.full_name}</span>
        <button className="btn btn-ghost btn-sm" onClick={logout}>
          <LogOut size={16} />
        </button>
      </div>
    </nav>
  );
}
