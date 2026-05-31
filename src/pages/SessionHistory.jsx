import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { History, Clock, Wrench } from 'lucide-react';
import api from '../services/api';

export default function SessionHistory() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    api.get('/sessions')
      .then(res => setSessions(res.data.sessions))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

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
        <h1>
          <History size={24} style={{ marginRight: 8, verticalAlign: 'middle', color: 'var(--accent-primary)' }} />
          Session History
        </h1>
      </div>

      {sessions.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">🕒</div>
          <h3>No sessions</h3>
          <p>You haven't created any sessions yet.</p>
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
                  {session.candidate_name && <span style={{ fontWeight: 400, color: 'var(--text-secondary)', marginLeft: 8 }}>— {session.candidate_name}</span>}
                </div>
                <div className="session-meta">
                  <span>
                    <Clock size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                    {formatDate(session.created_at)}
                  </span>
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
                {session.overall_score && <span className="badge badge-score" style={{ color: 'var(--accent-primary)' }}>{parseFloat(session.overall_score).toFixed(1)}/10</span>}
                {getBadge(session.status)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
