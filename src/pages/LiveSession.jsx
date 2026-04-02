import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Mic, MicOff, Lightbulb, Square, Clock, Brain, Zap, ChevronRight } from 'lucide-react';
import api from '../services/api';
import toast from 'react-hot-toast';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'https://klarhire.com';

export default function LiveSession() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [session, setSession] = useState(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [transcriptLines, setTranscriptLines] = useState([]);
  const [partialInterviewer, setPartialInterviewer] = useState('');
  const [partialCandidate, setPartialCandidate] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [followUps, setFollowUps] = useState(null);
  const [isThinking, setIsThinking] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [connected, setConnected] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showPauseConfirm, setShowPauseConfirm] = useState(false);

  const socketRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const transcriptEndRef = useRef(null);
  const timerRef = useRef(null);
  const partialIntTimerRef = useRef(null);
  const partialCandTimerRef = useRef(null);

  // Load session data
  useEffect(() => {
    api.get(`/sessions/${id}`)
      .then(res => {
        setSession(res.data.session);
        if (res.data.transcripts && res.data.transcripts.length > 0) {
          setTranscriptLines(res.data.transcripts.map(t => ({
            speaker: t.speaker,
            text: t.text,
            timestamp: t.created_at
          })));
        }
        if (res.data.suggestions && res.data.suggestions.length > 0) {
          const pastLive = res.data.suggestions.filter(s => s.suggestion_type === 'live');
          const pastFollowUp = res.data.suggestions.filter(s => s.suggestion_type === 'follow_up').pop();
          
          if (pastLive.length > 0) {
            setSuggestions(pastLive.map(s => typeof s.raw_ai_response === 'string' ? JSON.parse(s.raw_ai_response) : s.raw_ai_response).reverse());
          }
          if (pastFollowUp) {
            setFollowUps(typeof pastFollowUp.raw_ai_response === 'string' ? JSON.parse(pastFollowUp.raw_ai_response) : pastFollowUp.raw_ai_response);
          }
        }
      })
      .catch((err) => {
        console.error(err);
        toast.error('Session not found');
        navigate('/');
      });
  }, [id, navigate]);

  // Auto-scroll transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcriptLines, partialInterviewer, partialCandidate]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopCapture();
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
      clearInterval(timerRef.current);
    };
  }, []);

  const connectSocket = useCallback(() => {
    if (socketRef.current?.connected) return socketRef.current;

    const socket = io(`${SOCKET_URL}/live-session`, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 2000
    });

    socket.on('connect', () => {
      console.log('Socket connected');
      setConnected(true);
    });

    socket.on('disconnect', () => {
      console.log('Socket disconnected');
      setConnected(false);
    });

    socket.on('session-started', (data) => {
      console.log('Session started:', data.message);
      toast.success('AI is listening...');
    });

    socket.on('transcript-update', (data) => {
      if (data.line) {
        setTranscriptLines(prev => [...prev, data.line]);
        // Clear the partial for that speaker once their line is finalized
        if (data.line.speaker === 'Interviewer') {
          setPartialInterviewer('');
          clearTimeout(partialIntTimerRef.current);
        }
        if (data.line.speaker === 'Candidate') {
          setPartialCandidate('');
          clearTimeout(partialCandTimerRef.current);
        }
      }

      if (data.partial && typeof data.partial === 'object' && data.partial.speaker) {
        if (data.partial.speaker === 'Interviewer') {
          setPartialInterviewer(data.partial.text || '');
          clearTimeout(partialIntTimerRef.current);
          if (data.partial.text) {
            partialIntTimerRef.current = setTimeout(() => setPartialInterviewer(''), 4000);
          }
        } else if (data.partial.speaker === 'Candidate') {
          setPartialCandidate(data.partial.text || '');
          clearTimeout(partialCandTimerRef.current);
          if (data.partial.text) {
            partialCandTimerRef.current = setTimeout(() => setPartialCandidate(''), 4000);
          }
        }
      }
    });

    socket.on('ai-thinking', () => {
      setIsThinking(true);
    });

    socket.on('ai-suggestion', (data) => {
      setIsThinking(false);
      if (data.type === 'follow_up') {
        setFollowUps(data);
      } else {
        setSuggestions(prev => [data, ...prev]);
      }
    });

    socket.on('ai-suggestion-error', (data) => {
      setIsThinking(false);
      console.error('AI error:', data.message);
    });

    socket.on('stt-error', (data) => {
      console.error('STT error:', data.message);
      toast.error('Speech recognition error: ' + data.message);
    });

    socket.on('session-ended', (data) => {
      console.log('Session ended:', data);
    });

    socketRef.current = socket;
    return socket;
  }, []);

  const startCapture = async () => {
    try {
      // 1. Capture tab audio (Candidate)
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        audio: true,
        video: true, // Required by some browsers, we'll discard the video track
      });
      displayStream.getVideoTracks().forEach(track => track.stop());

      // 2. Capture mic audio (Interviewer) — aggressive echo cancellation
      //    to prevent candidate's voice from speakers bleeding into mic stream
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const displayAudioTracks = displayStream.getAudioTracks();
      const micAudioTracks = micStream.getAudioTracks();

      if (displayAudioTracks.length === 0 && micAudioTracks.length === 0) {
        toast.error('No audio captured.');
        return;
      }

      // Remove AudioContext mixing. Instead use separate recorders.
      const mixedStream = null;
      mediaStreamRef.current = { displayStream, micStream };

      // Connect socket and start session
      const socket = connectSocket();
      
      // Wait for connection then start
      const waitForConnection = () => {
        if (socket.connected) {
          socket.emit('start-session', {
            sessionId: id,
            jobRole: session.job_role,
            resumeText: session.resume_text || '',
            candidateName: session.candidate_name || 'Candidate',
          });
        } else {
          socket.once('connect', () => {
            socket.emit('start-session', {
              sessionId: id,
              jobRole: session.job_role,
              resumeText: session.resume_text || '',
              candidateName: session.candidate_name || 'Candidate',
            });
          });
        }
      };
      waitForConnection();

      // Interviewer Recorder (micStream)
      let recorderInt = null;
      if (micAudioTracks.length > 0) {
        // We only pass the audio track stream, so it cleanly captures mic.
        recorderInt = new MediaRecorder(new MediaStream([micAudioTracks[0]]), {
          mimeType: 'audio/webm;codecs=opus',
        });
        recorderInt.ondataavailable = (event) => {
          console.log("Audio chunk size (Mic):", event.data.size);
          if (event.data.size > 0 && socketRef.current?.connected) {
            event.data.arrayBuffer().then(buffer => {
              socketRef.current.emit('audio-chunk', { role: 'interviewer', audio: buffer });
            });
          }
        };
        recorderInt.start(2000);
      }

      // Candidate Recorder (displayStream)
      let recorderCand = null;
      if (displayAudioTracks.length > 0) {
        recorderCand = new MediaRecorder(new MediaStream([displayAudioTracks[0]]), {
          mimeType: 'audio/webm;codecs=opus',
        });
        recorderCand.ondataavailable = (event) => {
          console.log("Audio chunk size (Tab):", event.data.size);
          if (event.data.size > 0 && socketRef.current?.connected) {
            event.data.arrayBuffer().then(buffer => {
              socketRef.current.emit('audio-chunk', { role: 'candidate', audio: buffer });
            });
          }
        };
        recorderCand.start(2000);
      }

      mediaRecorderRef.current = {
        recorderInt,
        recorderCand
      };

      // Handle stream ending (user stops sharing tab)
      if (displayAudioTracks.length > 0) {
        displayAudioTracks[0].onended = () => {
          stopCapture();
          toast('Tab sharing ended', { icon: '⏹️' });
        };
      }

      setIsCapturing(true);

      // Start timer
      timerRef.current = setInterval(() => {
        setElapsedSeconds(prev => prev + 1);
      }, 1000);

    } catch (err) {
      console.error('Capture error:', err);
      if (err.name === 'NotAllowedError') {
        toast.error('Screen sharing was denied.');
      } else {
        toast.error('Failed to capture audio: ' + err.message);
      }
    }
  };

  const stopCapture = () => {
    if (mediaRecorderRef.current) {
      if (mediaRecorderRef.current.recorderInt && mediaRecorderRef.current.recorderInt.state !== 'inactive') {
        mediaRecorderRef.current.recorderInt.stop();
      }
      if (mediaRecorderRef.current.recorderCand && mediaRecorderRef.current.recorderCand.state !== 'inactive') {
        mediaRecorderRef.current.recorderCand.stop();
      }
    }
    if (mediaStreamRef.current) {
      if (mediaStreamRef.current.displayStream) {
        mediaStreamRef.current.displayStream.getTracks().forEach(t => t.stop());
      }
      if (mediaStreamRef.current.micStream) {
        mediaStreamRef.current.micStream.getTracks().forEach(t => t.stop());
      }
      if (mediaStreamRef.current.audioContext) {
        mediaStreamRef.current.audioContext.close();
      }
      mediaStreamRef.current = null;
    }
    if (socketRef.current) {
      socketRef.current.emit('stop-session');
    }
    setIsCapturing(false);
    clearInterval(timerRef.current);
  };

  const handlePauseSession = () => {
    setShowPauseConfirm(true);
  };

  const confirmPauseSession = () => {
    setShowPauseConfirm(false);
    stopCapture();
  };

  const handleEndSession = () => {
    setShowConfirm(true);
  };

  const confirmEndSession = async () => {
    setShowConfirm(false);
    toast.loading('Ending session and processing final transcript...', { id: 'report' });

    // 1. Stop capture — triggers final STT flush on the backend
    stopCapture();

    // 2. Wait for backend 'session-ended' event (means STT flush + DB writes are done)
    //    Fall back to 10 seconds if no event arrives
    await new Promise((resolve) => {
      const timeout = setTimeout(resolve, 10000);
      const socket = socketRef.current;
      if (socket?.connected) {
        socket.once('session-ended', () => {
          clearTimeout(timeout);
          resolve();
        });
      } else {
        clearTimeout(timeout);
        setTimeout(resolve, 3000);
      }
    });

    toast.loading('Generating final AI report... This may take a minute.', { id: 'report' });

    // 3. Now call the report API — transcripts should be committed to DB
    try {
      await api.post(`/sessions/${id}/report`);
      toast.success('Report generated!', { id: 'report' });
      navigate(`/session/${id}/report`);
    } catch (err) {
      console.error('Report error:', err);
      const msg = err.response?.data?.message || 'Failed to generate report.';
      toast.error(msg + ' You can retry from the dashboard.', { id: 'report' });
      navigate('/');
    }
  };

  const requestSuggestion = () => {
    if (socketRef.current?.connected) {
      socketRef.current.emit('request-suggestion');
    }
  };

  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  if (!session) return <div className="loading-spinner"><div className="spinner"></div></div>;

  return (
    <div className="live-session-page">
      {/* Header */}
      <div className="live-header">
        <div className="live-info">
          {isCapturing && <span className="badge badge-live">● LIVE</span>}
          <span style={{ fontWeight: 700 }}>{session.job_role}</span>
          {session.candidate_name && <span style={{ color: 'var(--text-muted)' }}>— {session.candidate_name}</span>}
        </div>
        <div className="live-timer">
          <Clock size={18} style={{ marginRight: 6, verticalAlign: 'middle' }} />
          {formatTime(elapsedSeconds)}
        </div>
      </div>

      {/* Main Body */}
      <div className="live-body">
        {/* Transcript Panel */}
        <div className="live-transcript-panel">
          <div className="panel-header">
            📝 Live Transcript
            <span style={{ marginLeft: 'auto', fontSize: '0.75rem' }}>{transcriptLines.length} lines</span>
          </div>
          <div className="live-transcript-content">
            {transcriptLines.length === 0 && !partialInterviewer && !partialCandidate && (
              <div className="empty-state" style={{ padding: 40 }}>
                <div className="empty-icon">🎙️</div>
                <h3>{isCapturing ? 'Listening...' : 'Ready to listen'}</h3>
                <p>{isCapturing ? 'Speak in the meeting — transcript will appear here' : 'Click "Start Listening" to capture your meeting audio'}</p>
              </div>
            )}
            {transcriptLines.map((line, idx) => (
              <div key={idx} className="transcript-line">
                <div className="speaker">{line.speaker}</div>
                {line.text}
              </div>
            ))}
            {partialInterviewer && (
              <div className="transcript-line partial" style={{ color: 'gray', fontStyle: 'italic' }}>
                <div className="speaker">Interviewer</div>
                {partialInterviewer}...
              </div>
            )}
            {partialCandidate && (
              <div className="transcript-line partial" style={{ color: 'gray', fontStyle: 'italic' }}>
                <div className="speaker">Candidate</div>
                {partialCandidate}...
              </div>
            )}
            <div ref={transcriptEndRef} />
          </div>
        </div>

        {/* AI Suggestions Panel */}
        <div className="live-ai-panel">
          <div className="panel-header">
            <Brain size={16} /> AI Suggestions
          </div>
          <div className="live-ai-content">
            {isThinking && (
              <div className="ai-thinking">
                <Zap size={16} /> Analyzing conversation...
              </div>
            )}

            {/* Follow-up suggestions block */}
            {followUps && (
              <div className="ai-follow-ups" style={{ animation: 'slideIn 0.3s ease' }}>
                <h4>🎯 Follow-up Questions</h4>
                
                {followUps.easy_questions && followUps.easy_questions.length > 0 && (
                  <div className="follow-up-section" style={{ marginTop: 12 }}>
                    <h5 style={{ color: 'var(--success)', marginBottom: 8, fontSize: '0.85rem' }}>🟢 Easy Questions</h5>
                    {followUps.easy_questions.map((q, i) => (
                      <div key={`easy-${i}`} className="follow-up-item" style={{ flexDirection: 'column', alignItems: 'flex-start', paddingBottom: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start' }}>
                          <ChevronRight size={14} style={{ flexShrink: 0, marginTop: 4 }} /> 
                          <span style={{ fontWeight: 500 }}>{q.question}</span>
                        </div>
                        {q.hint && (
                          <details style={{ marginTop: 6, paddingLeft: 22, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                            <summary style={{ cursor: 'pointer', outline: 'none' }}>💡 Hint</summary>
                            <div style={{ marginTop: 4, padding: '8px', background: 'var(--bg-secondary)', borderRadius: '4px' }}>{q.hint}</div>
                          </details>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {followUps.hard_questions && followUps.hard_questions.length > 0 && (
                  <div className="follow-up-section" style={{ marginTop: 16 }}>
                    <h5 style={{ color: 'var(--danger)', marginBottom: 8, fontSize: '0.85rem' }}>🔴 Hard Questions</h5>
                    {followUps.hard_questions.map((q, i) => (
                      <div key={`hard-${i}`} className="follow-up-item deep-dive" style={{ flexDirection: 'column', alignItems: 'flex-start', paddingBottom: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start' }}>
                          <ChevronRight size={14} style={{ flexShrink: 0, marginTop: 4 }} /> 
                          <span style={{ fontWeight: 500 }}>{q.question}</span>
                        </div>
                        {q.hint && (
                          <details style={{ marginTop: 6, paddingLeft: 22, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                            <summary style={{ cursor: 'pointer', outline: 'none' }}>💡 Hint</summary>
                            <div style={{ marginTop: 4, padding: '8px', background: 'var(--bg-secondary)', borderRadius: '4px' }}>{q.hint}</div>
                          </details>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Fallback for older sessions */}
                {!followUps.easy_questions && followUps.follow_ups?.map((q, i) => (
                  <div key={i} className="follow-up-item">
                    <ChevronRight size={14} style={{ flexShrink: 0 }} /> {q}
                  </div>
                ))}
                {!followUps.hard_questions && followUps.deep_dive?.map((q, i) => (
                  <div key={`deep-${i}`} className="follow-up-item deep-dive">
                    <ChevronRight size={14} style={{ flexShrink: 0 }} /> {q}
                  </div>
                ))}
                {followUps.tricky && (
                  <div className="follow-up-item tricky">
                    <ChevronRight size={14} style={{ flexShrink: 0 }} /> {followUps.tricky}
                  </div>
                )}
                {followUps.assessment && (
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 12 }}>
                    {followUps.assessment}
                  </p>
                )}
              </div>
            )}

            {/* Live suggestion cards */}
            {suggestions.map((s, idx) => (
              <div key={idx} className={`ai-suggestion-card ${idx === 0 ? 'latest' : ''}`}>
                {s.easy_question && (
                  <div className="suggestion-question" style={{ marginBottom: 16 }}>
                    <div style={{ color: 'var(--success)', fontSize: '0.75rem', fontWeight: 600, letterSpacing: '0.05em', marginBottom: 6 }}>🟢 EASY</div>
                    <div style={{ fontWeight: 500 }}>💡 {s.easy_question.question}</div>
                    {s.easy_question.hint && (
                      <details style={{ marginTop: 8, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        <summary style={{ cursor: 'pointer', outline: 'none' }}>💡 Hint</summary>
                        <div style={{ marginTop: 4, padding: '8px', background: 'var(--bg-secondary)', borderRadius: '4px' }}>{s.easy_question.hint}</div>
                      </details>
                    )}
                  </div>
                )}

                {s.hard_question && (
                  <div className="suggestion-question" style={{ marginBottom: 12 }}>
                    <div style={{ color: 'var(--danger)', fontSize: '0.75rem', fontWeight: 600, letterSpacing: '0.05em', marginBottom: 6 }}>🔴 HARD</div>
                    <div style={{ fontWeight: 500 }}>💡 {s.hard_question.question}</div>
                    {s.hard_question.hint && (
                      <details style={{ marginTop: 8, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        <summary style={{ cursor: 'pointer', outline: 'none' }}>💡 Hint</summary>
                        <div style={{ marginTop: 4, padding: '8px', background: 'var(--bg-secondary)', borderRadius: '4px' }}>{s.hard_question.hint}</div>
                      </details>
                    )}
                  </div>
                )}

                {/* Backward compatibility */}
                {s.question && !s.easy_question && !s.hard_question && (
                  <div className="suggestion-question">
                    💡 {s.question}
                  </div>
                )}

                {s.rationale && <div className="suggestion-rationale">{s.rationale}</div>}
                {s.observation && <div className="suggestion-rationale" style={{ color: 'var(--text-secondary)' }}>📊 {s.observation}</div>}
                <div className="suggestion-meta">
                  {s.live_score && <span className="suggestion-score">Score: {s.live_score}/10</span>}
                  {s.topic && <span className="suggestion-topic">{s.topic}</span>}
                </div>
              </div>
            ))}

            {suggestions.length === 0 && !followUps && !isThinking && (
              <div className="empty-state" style={{ padding: 30 }}>
                <div className="empty-icon">🤖</div>
                <h3>AI Ready</h3>
                <p>Suggestions will appear automatically as the conversation progresses</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="live-controls">
        {session.status === 'completed' ? (
          <div style={{ color: 'var(--text-secondary)', fontWeight: 500, display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle size={18} color="var(--success)" />
            This session has ended.
            <button className="btn btn-primary btn-sm" style={{ marginLeft: 16 }} onClick={() => navigate(`/session/${id}/report`)}>
              View Report
            </button>
          </div>
        ) : !isCapturing ? (
          <button className="btn btn-primary btn-lg" onClick={startCapture}>
            <Mic size={18} /> {transcriptLines.length > 0 ? 'Resume Listening' : 'Start Listening'}
          </button>
        ) : (
          <>
            <button className="btn btn-ghost" onClick={handlePauseSession}>
              <MicOff size={18} /> Pause
            </button>
            <button className="btn btn-secondary" onClick={requestSuggestion}>
              <Lightbulb size={18} /> Get AI Tips
            </button>
            <button className="btn btn-danger" onClick={handleEndSession}>
              <Square size={18} /> End & Report
            </button>
          </>
        )}
      </div>
      {/* End Modal */}
      {showConfirm && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">End Live Session</div>
            <div className="modal-body">
              Are you sure you want to end this live session and generate the report? This action cannot be undone and you won't be able to resume capturing.
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setShowConfirm(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={confirmEndSession}>Yes, End & Report</button>
            </div>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {showPauseConfirm && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">Pause Live Session</div>
            <div className="modal-body">
              Are you sure you want to pause audio capturing? You will need to select the browser tab again when you decide to resume.
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setShowPauseConfirm(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={confirmPauseSession}>Yes, Pause</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
