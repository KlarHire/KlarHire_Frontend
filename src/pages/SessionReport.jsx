import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, TrendingUp, MessageSquare, Shield, Target, CheckCircle, XCircle, FileText, Download, HelpCircle, Wrench } from 'lucide-react';
import api from '../services/api';

export default function SessionReport() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get(`/sessions/${id}`)
      .then(res => setData(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="loading-spinner"><div className="spinner"></div></div>;
  if (!data) return <div className="empty-state"><h3>Session not found</h3></div>;

  const { session, score, transcripts, suggestions } = data;
  const reportJson = (() => {
    if (!score?.raw_ai_response) return {};
    if (typeof score.raw_ai_response === 'string') {
      try {
        return JSON.parse(score.raw_ai_response);
      } catch {
        return {};
      }
    }
    return score.raw_ai_response;
  })();
  const questionEvaluations = Array.isArray(reportJson.question_evaluations)
    ? reportJson.question_evaluations
    : [];
  const transcriptQuestions = (transcripts || [])
    .filter(item => String(item.speaker || '').toLowerCase() === 'interviewer')
    .map(item => String(item.text || '').trim())
    .filter(text => text && (
      text.includes('?')
      || /^(what|why|how|when|where|which|who|can|could|would|do|does|did|is|are|have|has|tell me|walk me|describe|explain)\b/i.test(text)
    ));
  const askedQuestions = [...questionEvaluations.map(item => item.question), ...transcriptQuestions]
    .filter(Boolean)
    .filter((question, index, all) => (
      all.findIndex(item => String(item).trim().toLowerCase() === String(question).trim().toLowerCase()) === index
    ));
  const incorrectAnswerCount = Number.isFinite(Number(reportJson.incorrect_answer_count))
    ? Number(reportJson.incorrect_answer_count)
    : questionEvaluations.filter(q => {
      const verdict = String(q.verdict || '').toLowerCase().replace(/\s+/g, '_');
      return ['incorrect', 'not_answered'].includes(verdict);
    }).length;

  const getRecBanner = (rec) => {
    const styles = {
      strong_hire: { bg: 'var(--success-bg)', color: 'var(--success)', border: 'var(--success)', label: '🎉 STRONG HIRE' },
      hire: { bg: 'var(--success-bg)', color: 'var(--success)', border: 'var(--border)', label: '✅ HIRE' },
      neutral: { bg: 'var(--warning-bg)', color: 'var(--warning)', border: 'var(--border)', label: '🤔 NEUTRAL' },
      no_hire: { bg: 'var(--danger-bg)', color: 'var(--danger)', border: 'var(--border)', label: '❌ NO HIRE' },
      strong_no_hire: { bg: 'var(--danger-bg)', color: 'var(--danger)', border: 'var(--danger)', label: '⛔ STRONG NO HIRE' },
    };
    const s = styles[rec] || styles.neutral;
    return (
      <div className="recommendation-banner" style={{ background: s.bg, color: s.color, border: `1px solid ${s.border}` }}>
        <h3>{s.label}</h3>
        {score?.recommendation_reason && <p>{score.recommendation_reason}</p>}
      </div>
    );
  };

  const handlePrintPDF = () => {
    const originalTitle = document.title;
      const dateStr = new Date().toISOString().split('T')[0];
      const safeName = (session.candidate_name || 'Candidate').replace(/[^a-zA-Z0-9]/g, '_');
      const safeRole = (session.job_role || 'Role').replace(/[^a-zA-Z0-9]/g, '_');
      
      document.title = `TalentCourt_Report_${safeName}_${safeRole}_${dateStr}`;
      window.print();
      
      // Give the browser dialogue a moment to catch the title before reverting
      setTimeout(() => {
        document.title = originalTitle;
      }, 100);
    };

  return (
    <div className="report-page">
      <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 24, color: 'var(--text-muted)', fontSize: '0.85rem' }}>
        <ArrowLeft size={16} /> Back to Dashboard
      </Link>

      <div className="report-header">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h1>Interview Report</h1>
            <div className="report-role">{session.job_role}</div>
            {session.candidate_name && <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>{session.candidate_name}</div>}
            {session.duration_seconds > 0 && (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginTop: 4 }}>
                Duration: {Math.round(session.duration_seconds / 60)} minutes
              </div>
            )}
          </div>
          <button className="btn btn-secondary" onClick={handlePrintPDF} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Download size={16} /> Download PDF
          </button>
        </div>
      </div>

      {/* Recommendation */}
      {score?.hiring_recommendation && getRecBanner(score.hiring_recommendation)}

      {/* Scores */}
      {score && (
        <div className="scores-grid">
          <div className="score-card">
            <div className="score-value">{parseFloat(score.overall_score || 0).toFixed(1)}</div>
            <div className="score-label"><TrendingUp size={12} /> Overall</div>
          </div>
          <div className="score-card">
            <div className="score-value">{parseFloat(score.technical_score || 0).toFixed(1)}</div>
            <div className="score-label"><Target size={12} /> Technical</div>
          </div>
          <div className="score-card">
            <div className="score-value">{parseFloat(score.communication_score || 0).toFixed(1)}</div>
            <div className="score-label"><MessageSquare size={12} /> Communication</div>
          </div>
          <div className="score-card">
            <div className="score-value">{parseFloat(score.confidence_score || 0).toFixed(1)}</div>
            <div className="score-label"><Shield size={12} /> Confidence</div>
          </div>
          <div className="score-card">
            <div className="score-value">{parseFloat(score.relevance_score || 0).toFixed(1)}</div>
            <div className="score-label"><Target size={12} /> Relevance</div>
          </div>
        </div>
      )}

      {/* Summary */}
      {score?.ai_summary && (
        <div className="report-section">
          <h2><FileText size={18} /> AI Summary</h2>
          <div className="report-summary">{score.ai_summary}</div>
        </div>
      )}

      {/* Questions Asked */}
      {askedQuestions.length > 0 && (
        <div className="report-section">
          <h2><HelpCircle size={18} /> Interview Questions Asked ({askedQuestions.length})</h2>
          <ol className="report-list interview-question-list">
            {askedQuestions.map((question, index) => (
              <li key={index}>{String(question)}</li>
            ))}
          </ol>
        </div>
      )}

      {/* Question Evaluation */}
      {questionEvaluations.length > 0 && (
        <div className="report-section">
          <h2><HelpCircle size={18} /> Question Evaluation</h2>
          <div className="qa-summary-grid">
            <div className="qa-summary-card">
              <div className="qa-summary-value">{questionEvaluations.length}</div>
              <div className="qa-summary-label">Questions Evaluated</div>
            </div>
            <div className="qa-summary-card danger">
              <div className="qa-summary-value">{incorrectAnswerCount}</div>
              <div className="qa-summary-label">Incorrect / Not Answered</div>
            </div>
          </div>
          <div className="qa-evaluation-list">
            {questionEvaluations.map((item, i) => {
              const verdict = String(item.verdict || 'partial').toLowerCase().replace(/\s+/g, '_');
              const verdictLabel = verdict.replace(/_/g, ' ');
              return (
                <div key={i} className="qa-evaluation-item">
                  <div className="qa-evaluation-header">
                    <div className="qa-question">Q{i + 1}. {item.question || 'Question not captured'}</div>
                    <span className={`qa-verdict ${verdict}`}>{verdictLabel}</span>
                  </div>
                  <div className="qa-columns">
                    <div>
                      <h4>Answer Given</h4>
                      <p>{item.candidate_answer || 'Not answered'}</p>
                    </div>
                    <div>
                      <h4>Correct Answer</h4>
                      <p>{item.correct_answer || 'No reference answer available.'}</p>
                    </div>
                  </div>
                  {item.explanation && <div className="qa-explanation">{item.explanation}</div>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Strengths */}
      {score?.strengths?.length > 0 && (
        <div className="report-section">
          <h2 style={{ color: 'var(--success)' }}><CheckCircle size={18} /> Strengths</h2>
          <ul className="report-list">
            {score.strengths.map((s, i) => (
              <li key={i} style={{ borderLeft: '3px solid var(--success)' }}>
                <CheckCircle size={14} style={{ color: 'var(--success)', flexShrink: 0 }} /> {s}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Weaknesses */}
      {score?.weaknesses?.length > 0 && (
        <div className="report-section">
          <h2 style={{ color: 'var(--danger)' }}><XCircle size={18} /> Weaknesses</h2>
          <ul className="report-list">
            {score.weaknesses.map((w, i) => (
              <li key={i} style={{ borderLeft: '3px solid var(--danger)' }}>
                <XCircle size={14} style={{ color: 'var(--danger)', flexShrink: 0 }} /> {w}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Context (JD, Skills and Resume) */}
      {(session.job_role || session.job_description || session.skills_text || session.resume_text) && (
        <div className="report-section">
          <h2><FileText size={18} /> Interview Context</h2>
          <div className="card" style={{ maxHeight: 300, overflowY: 'auto' }}>
            {(session.job_role || session.job_description) && (
              <div style={{ marginBottom: (session.skills_text || session.resume_text) ? 20 : 0 }}>
                <h4 style={{ marginBottom: 8, fontSize: '1rem', color: 'var(--accent-primary)' }}>Job Description / Title</h4>
                <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                  {session.job_description || session.job_role}
                </div>
              </div>
            )}
            {session.skills_text && (
              <div style={{ marginBottom: session.resume_text ? 20 : 0 }}>
                <h4 style={{ marginBottom: 8, fontSize: '1rem', color: 'var(--success)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Wrench size={14} /> Target Skills
                </h4>
                <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.9rem', color: 'var(--text-secondary)', background: 'var(--success-bg)', padding: 12, borderRadius: 4 }}>
                  {session.skills_text}
                </div>
              </div>
            )}
            {session.resume_text && (
              <div>
                <h4 style={{ marginBottom: 8, fontSize: '1rem', color: 'var(--accent-primary)' }}>Candidate Resume</h4>
                <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.9rem', color: 'var(--text-secondary)', fontFamily: 'monospace', background: 'var(--bg-secondary)', padding: 12, borderRadius: 4 }}>
                  {session.resume_text}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Transcript */}
      {transcripts?.length > 0 && (
        <div className="report-section">
          <h2><MessageSquare size={18} /> Full Transcript ({transcripts.length} lines)</h2>
          <div className="card" style={{ maxHeight: 400, overflowY: 'auto' }}>
            {transcripts.map((t, i) => (
              <div key={i} className="transcript-line" style={{ margin: '0 0 8px 0' }}>
                <div className="speaker">{t.speaker}</div>
                {t.text}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AI Suggestions Log */}
      {suggestions?.length > 0 && (
        <div className="report-section">
          <h2><Target size={18} /> AI Suggestions During Session ({suggestions.length})</h2>
          <div className="card" style={{ maxHeight: 300, overflowY: 'auto' }}>
            {suggestions.map((s, i) => (
              <div key={i} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: 4 }}>
                  💡 {s.question}
                </div>
                {s.observation && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{s.observation}</div>}
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  {s.suggestion_type} • Score: {s.live_score || '—'}/10 • {s.topic || ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ textAlign: 'center', marginTop: 40 }}>
        <Link to="/" className="btn btn-primary">
          <ArrowLeft size={16} /> Back to Dashboard
        </Link>
      </div>
    </div>
  );
}
