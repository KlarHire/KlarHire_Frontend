import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, Briefcase, FileText, User, Wrench } from 'lucide-react';
import api from '../services/api';
import toast from 'react-hot-toast';

export default function NewSession() {
  const [form, setForm] = useState({
    job_role: '',
    candidate_name: '',
    job_description: '',
    skills_text: '',
    resume_text: '',
  });
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.job_role.trim()) {
      toast.error('Job role is required');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post('/sessions', form);
      toast.success('Session created! Ready to go live.');
      navigate(`/session/${res.data.session.id}/live`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create session');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="new-session-page">
      <h1>
        <Mic size={28} style={{ verticalAlign: 'middle', marginRight: 8 }} />
        New Interview Session
      </h1>
      <p className="page-subtitle">
        Set up the context for your AI copilot. The more info you provide, the smarter the suggestions.
      </p>

      <form onSubmit={handleSubmit}>
        <div className="card" style={{ marginBottom: 24 }}>
          <div className="form-group">
            <label>
              <Briefcase size={14} style={{ marginRight: 4 }} />
              Job Role *
            </label>
            <input
              type="text"
              name="job_role"
              className="form-control"
              placeholder="e.g. Senior Backend Engineer, Product Manager, Data Scientist"
              value={form.job_role}
              onChange={handleChange}
              required
            />
          </div>

          <div className="form-group">
            <label>
              <User size={14} style={{ marginRight: 4 }} />
              Candidate Name (optional)
            </label>
            <input
              type="text"
              name="candidate_name"
              className="form-control"
              placeholder="e.g. John Doe"
              value={form.candidate_name}
              onChange={handleChange}
            />
          </div>

          <div className="form-group">
            <label>
              <FileText size={14} style={{ marginRight: 4 }} />
              Job Description (optional)
            </label>
            <textarea
              name="job_description"
              className="form-control"
              placeholder="Paste the job description here for more relevant AI suggestions..."
              value={form.job_description}
              onChange={handleChange}
              rows={4}
            />
          </div>

          <div className="form-group">
            <label>
              <Wrench size={14} style={{ marginRight: 4 }} />
              Target skills (optional)
            </label>
            <textarea
              name="skills_text"
              className="form-control"
              placeholder="Add required or focus skills, e.g. React, Node.js, PostgreSQL, system design..."
              value={form.skills_text}
              onChange={handleChange}
              rows={3}
            />
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>
              <FileText size={14} style={{ marginRight: 4 }} />
              Candidate Resume (paste text)
            </label>
            <textarea
              name="resume_text"
              className="form-control"
              placeholder="Paste the candidate's resume text here. This helps AI generate role-specific questions..."
              value={form.resume_text}
              onChange={handleChange}
              rows={6}
            />
          </div>
        </div>

        <button type="submit" className="btn btn-primary btn-lg" disabled={loading} style={{ width: '100%' }}>
          {loading ? 'Creating...' : '🎙️ Create & Start Live Session'}
        </button>
      </form>
    </div>
  );
}
