import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PlusCircle, Clock, CheckCircle, BarChart3, Radio, Wrench } from 'lucide-react';
import api from '../services/api';

export default function Dashboard() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    api.get('/sessions')
      .then(res => setSessions(res.data.sessions))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const completedSessions = sessions.filter(s => s.status === 'completed');
  const liveSessions = sessions.filter(s => s.status === 'live');
  const avgScore = completedSessions.length > 0
    ? (completedSessions.reduce((sum, s) => sum + (parseFloat(s.overall_score) || 0), 0) / completedSessions.length).toFixed(1)
    : '—';

  const formatDate = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  const formatSkillsPreview = (skills) => {
    if (!skills) return '';
    return skills.replace(/\s+/g, ' ').trim();
  };

  const getBadge = (status) => {
    const map = { live: 'badge-live', completed: 'badge-completed', setup: 'badge-setup' };
    return <span className={`badge ${map[status] || 'badge-setup'}`}>{status}</span>;
  };

  const getRecommendationBadge = (rec) => {
    if (!rec) return null;
    const map = {
      strong_hire: 'badge-strong-hire',
      hire: 'badge-hire',
      neutral: 'badge-neutral',
      no_hire: 'badge-no-hire',
      strong_no_hire: 'badge-strong-no-hire',
    };
    return <span className={`badge ${map[rec] || ''}`}>{rec.replace(/_/g, ' ')}</span>;
  };

  if (loading) return <div className="loading-spinner"><div className="spinner"></div></div>;

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto' }}>
      <div className="dashboard-header">
        <h1>Dashboard</h1>
        <Link to="/new-session" className="btn btn-primary">
          <PlusCircle size={18} /> New Session
        </Link>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon" style={{ background: 'var(--info-bg)', color: 'var(--info)' }}>
            <BarChart3 size={24} />
          </div>
          <div>
            <div className="stat-value">{sessions.length}</div>
            <div className="stat-label">Total Sessions</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon" style={{ background: 'var(--success-bg)', color: 'var(--success)' }}>
            <CheckCircle size={24} />
          </div>
          <div>
            <div className="stat-value">{completedSessions.length}</div>
            <div className="stat-label">Completed</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
            <Radio size={24} />
          </div>
          <div>
            <div className="stat-value">{liveSessions.length}</div>
            <div className="stat-label">Live Now</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon" style={{ background: 'var(--accent-glow)', color: 'var(--accent-secondary)' }}>
            <BarChart3 size={24} />
          </div>
          <div>
            <div className="stat-value">{avgScore}</div>
            <div className="stat-label">Avg Score</div>
          </div>
        </div>
      </div>

      <h2 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 16 }}>
        <Clock size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
        Recent Sessions
      </h2>

      {sessions.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">🎙️</div>
          <h3>No sessions yet</h3>
          <p style={{ marginBottom: 20 }}>Start your first AI-assisted interview session</p>
          <Link to="/new-session" className="btn btn-primary">
            <PlusCircle size={18} /> Start First Session
          </Link>
        </div>
      ) : (
        <div className="sessions-grid">
          {sessions.map(session => (
            <div
              key={session.id}
              className="session-card"
              onClick={() => navigate(`/session/${session.id}/details`)}
            >
              <div className="session-info">
                <div className="session-role">
                  {session.job_role}
                  {session.candidate_name && <span style={{ fontWeight: 400, color: 'var(--text-muted)', marginLeft: 8 }}>— {session.candidate_name}</span>}
                </div>
                <div className="session-meta">
                  <span>{formatDate(session.created_at)}</span>
                  {session.duration_seconds > 0 && <span>{Math.round(session.duration_seconds / 60)} min</span>}
                </div>
                {session.skills_text && (
                  <div className="session-skills">
                    <Wrench size={12} /> {formatSkillsPreview(session.skills_text)}
                  </div>
                )}
              </div>
              <div className="session-actions">
                {getRecommendationBadge(session.hiring_recommendation)}
                {session.overall_score && <span className="badge badge-score" style={{ color: 'var(--accent-secondary)' }}>{parseFloat(session.overall_score).toFixed(1)}/10</span>}
                {getBadge(session.status)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
