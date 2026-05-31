import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, User, Briefcase, FileText, CheckCircle, Radio, XCircle, Wrench } from 'lucide-react';
import api from '../services/api';
import toast from 'react-hot-toast';

export default function SessionDetails() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showConfirm, setShowConfirm] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    api.get(`/sessions/${id}`)
      .then(res => setData(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  const handleEndSession = () => {
    setShowConfirm(true);
  };

  const confirmEndSession = async () => {
    setShowConfirm(false);
    setLoading(true);
    try {
      await api.put(`/sessions/${id}/end`);
      toast.success('Session manually ended');
      navigate(`/session/${id}/report`);
    } catch (err) {
      toast.error('Failed to end session');
      setLoading(false);
    }
  };

  if (loading) return <div className="loading-spinner"><div className="spinner"></div></div>;
  if (!data) return <div className="empty-state"><h3>Session not found</h3></div>;

  const { session } = data;

  const formatDate = (d) => new Date(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  return (
    <div className="new-session-page" style={{ maxWidth: 800 }}>
      <Link to="/history" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 24, color: 'var(--text-secondary)', fontSize: '0.9rem', fontWeight: 500 }}>
        <ArrowLeft size={16} /> Back to History
      </Link>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 }}>
        <div>
          <h1 style={{ marginBottom: 4 }}>Session Details</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>{formatDate(session.created_at)}</p>
        </div>
        <div>
          {session.status === 'completed' && (
            <button className="btn btn-primary" onClick={() => navigate(`/session/${session.id}/report`)}>
              <FileText size={16} /> View Final Report
            </button>
          )}
          {session.status !== 'completed' && (
            <button className="btn btn-primary" onClick={() => navigate(`/session/${session.id}/live`)}>
              <Radio size={16} /> Join Session
            </button>
          )}
          {session.status !== 'completed' && (
            <button className="btn btn-danger" style={{ marginLeft: 12 }} onClick={handleEndSession}>
              <XCircle size={16} /> End Session
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Briefcase size={20} color="var(--accent-primary)" /> Basic Information
        </h2>
        
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 4, fontWeight: 500, textTransform: 'uppercase' }}>Job Role</div>
            <div style={{ fontSize: '1.05rem', color: 'var(--text-primary)', fontWeight: 500 }}>{session.job_role}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 4, fontWeight: 500, textTransform: 'uppercase' }}>Candidate Name</div>
            <div style={{ fontSize: '1.05rem', color: 'var(--text-primary)', fontWeight: 500 }}>
              {session.candidate_name || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>Not provided</span>}
            </div>
          </div>
        </div>
        
        <div>
          <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 4, fontWeight: 500, textTransform: 'uppercase' }}>Status</div>
          <span className={`badge badge-${session.status === 'completed' ? 'completed' : session.status === 'live' ? 'live' : 'setup'}`}>
            {session.status}
          </span>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <FileText size={20} color="var(--warning)" /> Job Description
        </h2>
        {session.job_description ? (
          <div style={{ background: 'var(--bg-secondary)', padding: 16, borderRadius: 8, fontSize: '0.95rem', whiteSpace: 'pre-wrap', color: 'var(--text-secondary)', maxHeight: 300, overflowY: 'auto' }}>
            {session.job_description}
          </div>
        ) : (
          <div style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>No job description provided for this session.</div>
        )}
      </div>

      <div className="card" style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Wrench size={20} color="var(--success)" /> Target Skills
        </h2>
        {session.skills_text ? (
          <div style={{ background: 'var(--bg-secondary)', padding: 16, borderRadius: 8, fontSize: '0.95rem', whiteSpace: 'pre-wrap', color: 'var(--text-secondary)', maxHeight: 220, overflowY: 'auto' }}>
            {session.skills_text}
          </div>
        ) : (
          <div style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>No target skills provided for this session.</div>
        )}
      </div>

      <div className="card">
        <h2 style={{ fontSize: '1.2rem', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <User size={20} color="var(--accent-primary)" /> Candidate Resume
        </h2>
        {session.resume_text ? (
          <div style={{ background: 'var(--bg-secondary)', padding: 16, borderRadius: 8, fontSize: '0.95rem', whiteSpace: 'pre-wrap', color: 'var(--text-secondary)', maxHeight: 400, overflowY: 'auto' }}>
            {session.resume_text}
          </div>
        ) : (
          <div style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>No resume provided for this session.</div>
        )}
      </div>

      {/* Modal */}
      {showConfirm && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">End Session</div>
            <div className="modal-body">
              Are you sure you want to manually end this session? Once ended, it will be marked as completed and cannot be restarted.
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setShowConfirm(false)}>Cancel</button>
              <button className="btn btn-danger" onClick={confirmEndSession}>Yes, End Session</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
