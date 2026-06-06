import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Mic, MicOff, Lightbulb, Square, Clock, Brain, Zap, ChevronRight, CheckCircle } from 'lucide-react';
import api from '../services/api';
import log from '../utils/logger';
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
  const recorderRotationTimerRef = useRef(null);
  const recorderRotationPendingRef = useRef(false);
  const captureActiveRef = useRef(false);

  // ── Track audio chunk counts for logging ──────────────────────
  const audioChunkCountRef = useRef({ interviewer: 0, candidate: 0 });

  // Load session data
  useEffect(() => {
    log.info('UI', `Loading session data for id=${id}`);
    api.get(`/sessions/${id}`)
      .then(res => {
        setSession(res.data.session);
        log.info('UI', 'Session data loaded', {
          sessionId: id,
          jobRole: res.data.session?.job_role,
          status: res.data.session?.status,
          candidateName: res.data.session?.candidate_name || 'none',
        });
        if (res.data.transcripts && res.data.transcripts.length > 0) {
          setTranscriptLines(res.data.transcripts.map(t => ({
            speaker: t.speaker,
            text: t.text,
            timestamp: t.created_at
          })));
          log.info('UI', 'Restored previous transcripts', {
            count: res.data.transcripts.length,
          });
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
          log.info('UI', 'Restored previous suggestions', {
            liveCount: pastLive.length,
            hasFollowUp: !!pastFollowUp,
          });
        }
      })
      .catch((err) => {
        log.error('UI', 'Failed to load session', { sessionId: id, error: err.message });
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
      log.info('UI', 'LiveSession component unmounting — cleaning up');
      stopCapture();
      if (socketRef.current) {
        socketRef.current.disconnect();
        log.ws('EVENT', 'disconnect (unmount cleanup)');
      }
      clearInterval(timerRef.current);
    };
  }, []);

  const connectSocket = useCallback(() => {
    if (socketRef.current?.connected) {
      log.debug('SOCKET', 'connectSocket called but already connected', { socketId: socketRef.current.id });
      return socketRef.current;
    }

    log.info('SOCKET', 'Initiating WebSocket connection', {
      url: `${SOCKET_URL}/live-session`,
      transports: 'websocket,polling',
    });

    const connectStartMs = Date.now();

    const socket = io(`${SOCKET_URL}/live-session`, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 2000
    });

    // ── Connection lifecycle logging ─────────────────────────────
    socket.on('connect', () => {
      const connectDurationMs = Date.now() - connectStartMs;
      log.ws('EVENT', 'connect', {
        socketId: socket.id,
        transport: socket.io?.engine?.transport?.name || 'unknown',
        connectDurationMs,
      });
      setConnected(true);
    });

    socket.on('disconnect', (reason) => {
      log.ws('EVENT', 'disconnect', {
        socketId: socket.id,
        reason,
      });
      setConnected(false);
    });

    socket.on('connect_error', (err) => {
      log.error('SOCKET', 'connect_error', {
        message: err.message,
        type: err.type,
        description: err.description?.message || err.description || 'none',
      });
    });

    socket.on('reconnect_attempt', (attemptNumber) => {
      log.ws('EVENT', 'reconnect_attempt', { attempt: attemptNumber });
    });

    socket.on('reconnect', (attemptNumber) => {
      log.ws('EVENT', 'reconnect_success', {
        socketId: socket.id,
        attempt: attemptNumber,
        transport: socket.io?.engine?.transport?.name || 'unknown',
      });
    });

    socket.on('reconnect_error', (err) => {
      log.error('SOCKET', 'reconnect_error', { error: err.message });
    });

    socket.on('reconnect_failed', () => {
      log.error('SOCKET', 'reconnect_failed — all attempts exhausted');
    });

    // ── Transport upgrade tracking ──────────────────────────────
    socket.io?.engine?.on('upgrade', (transport) => {
      log.ws('EVENT', 'transport_upgrade', {
        newTransport: transport.name,
        socketId: socket.id,
      });
    });

    // ── Application event logging ───────────────────────────────
    socket.on('session-started', (data) => {
      log.ws('RECV', 'session-started', { message: data.message });
      toast.success('AI is listening...');
    });

    socket.on('transcript-update', (data) => {
      if (data.line) {
        log.ws('RECV', 'transcript-update (line)', {
          speaker: data.line.speaker,
          textLength: data.line.text?.length || 0,
          preview: data.line.text?.substring(0, 60) || '',
        });
        setTranscriptLines(prev => [...prev, data.line]);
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
        if (data.partial.text) {
          log.debug('SOCKET', 'transcript-update (partial)', {
            speaker: data.partial.speaker,
            textLength: data.partial.text?.length || 0,
          });
        }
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
      log.ws('RECV', 'ai-thinking');
      setIsThinking(true);
    });

    socket.on('ai-suggestion', (data) => {
      setIsThinking(false);
      log.ws('RECV', 'ai-suggestion', {
        type: data.type,
        hasEasyQ: !!data.easy_question,
        hasHardQ: !!data.hard_question,
        easyCount: data.easy_questions?.length || 0,
        hardCount: data.hard_questions?.length || 0,
        score: data.live_score || data.score || 'n/a',
        linesUsed: data.transcriptLinesUsed,
      });
      if (data.type === 'follow_up') {
        setFollowUps(data);
      } else {
        setSuggestions(prev => [data, ...prev]);
      }
    });

    socket.on('ai-suggestion-error', (data) => {
      setIsThinking(false);
      log.error('SOCKET', 'ai-suggestion-error received', { message: data.message });
    });

    socket.on('stt-error', (data) => {
      log.error('SOCKET', 'stt-error received', { message: data.message });
      toast.error('Speech recognition error: ' + data.message);
    });

    socket.on('session-ended', (data) => {
      log.ws('RECV', 'session-ended', {
        totalLines: data.totalLines,
        durationSeconds: data.durationSeconds,
      });
    });

    socketRef.current = socket;
    return socket;
  }, []);

  const startCapture = async () => {
    log.info('CAPTURE', '🎬 Starting audio capture flow');
    try {
      // 1. Capture tab audio (Candidate)
      log.info('CAPTURE', 'Requesting display media (tab audio)...');
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        audio: true,
        video: true,
      });
      displayStream.getVideoTracks().forEach(track => track.stop());
      log.info('CAPTURE', 'Display media acquired', {
        audioTracks: displayStream.getAudioTracks().length,
      });

      // 2. Capture mic audio (Interviewer)
      log.info('CAPTURE', 'Requesting microphone access...');
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      log.info('CAPTURE', 'Microphone acquired', {
        audioTracks: micStream.getAudioTracks().length,
        label: micStream.getAudioTracks()[0]?.label || 'unknown',
      });

      const displayAudioTracks = displayStream.getAudioTracks();
      const micAudioTracks = micStream.getAudioTracks();

      if (displayAudioTracks.length === 0 && micAudioTracks.length === 0) {
        log.error('CAPTURE', 'No audio tracks acquired from either source');
        toast.error('No audio captured.');
        return;
      }

      log.info('CAPTURE', 'Audio tracks summary', {
        micTracks: micAudioTracks.length,
        tabTracks: displayAudioTracks.length,
      });

      const mixedStream = null;
      mediaStreamRef.current = { displayStream, micStream };

      // Connect socket and start session
      const socket = connectSocket();
      
      const emitStartSession = () => {
        const payload = {
          sessionId: id,
          jobRole: session.job_role,
          jobDescription: session.job_description || '',
          skillsText: session.skills_text || '',
          resumeText: session.resume_text || '',
          candidateName: session.candidate_name || 'Candidate',
        };
        log.ws('EMIT', 'start-session', {
          sessionId: id,
          jobRole: session.job_role,
          candidateName: session.candidate_name || 'Candidate',
          jobDescriptionLength: (session.job_description || '').length,
          skillsLength: (session.skills_text || '').length,
          resumeLength: (session.resume_text || '').length,
        });
        socket.emit('start-session', payload);
      };

      if (socket.connected) {
        emitStartSession();
      } else {
        log.info('SOCKET', 'Waiting for socket connection before emitting start-session...');
        socket.once('connect', () => {
          emitStartSession();
        });
      }

      // Reset audio chunk counts
      audioChunkCountRef.current = { interviewer: 0, candidate: 0 };

      const createRecorder = (track, role) => {
        if (!track || track.readyState !== 'live') return null;

        const recorder = new MediaRecorder(new MediaStream([track]), {
          mimeType: 'audio/webm;codecs=opus',
        });
        recorder.ondataavailable = (event) => {
          audioChunkCountRef.current[role]++;
          const chunkNum = audioChunkCountRef.current[role];
          if (chunkNum <= 3 || chunkNum % 5 === 0) {
            log.ws('EMIT', 'audio-chunk', {
              role,
              chunkNum,
              bytes: event.data.size,
              socketConnected: !!socketRef.current?.connected,
            });
          }
          if (event.data.size > 0 && socketRef.current?.connected) {
            event.data.arrayBuffer().then(buffer => {
              socketRef.current?.emit('audio-chunk', { role, audio: buffer });
            });
          }
        };
        recorder.onerror = (err) => {
          log.error('CAPTURE', `MediaRecorder error (${role})`, {
            error: err.error?.message || String(err),
          });
        };
        recorder.onstart = () => log.info('CAPTURE', `MediaRecorder started (${role})`, { timeslice: '2000ms' });
        recorder.onstop = () => log.info('CAPTURE', `MediaRecorder stopped (${role})`, {
          totalChunks: audioChunkCountRef.current[role],
        });
        recorder.start(2000);
        return recorder;
      };

      const startRecorders = () => {
        mediaRecorderRef.current = {
          recorderInt: createRecorder(micAudioTracks[0], 'interviewer'),
          recorderCand: createRecorder(displayAudioTracks[0], 'candidate'),
        };
        return mediaRecorderRef.current;
      };

      const stopRecorderAndDrain = (recorder) => new Promise(resolve => {
        if (!recorder || recorder.state === 'inactive') {
          resolve();
          return;
        }
        recorder.addEventListener('stop', resolve, { once: true });
        recorder.stop();
      });

      const rotateRecorders = async () => {
        if (
          !captureActiveRef.current ||
          recorderRotationPendingRef.current ||
          !socketRef.current?.connected
        ) return;
        recorderRotationPendingRef.current = true;
        log.info('CAPTURE', 'Rotating audio recorders before Google STT limit');

        try {
          const current = mediaRecorderRef.current || {};
          await Promise.all([
            stopRecorderAndDrain(current.recorderInt),
            stopRecorderAndDrain(current.recorderCand),
          ]);
          await new Promise(resolve => setTimeout(resolve, 100));

          if (!captureActiveRef.current) return;

          await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('STT rotation acknowledgement timed out')), 10000);
            socketRef.current.emit('rotate-stt-streams', (response) => {
              clearTimeout(timeout);
              if (response?.ok) resolve();
              else reject(new Error(response?.message || 'STT rotation failed'));
            });
          });

          if (captureActiveRef.current) startRecorders();
          log.info('CAPTURE', 'Audio recorders rotated successfully');
        } catch (err) {
          log.error('CAPTURE', 'Audio recorder rotation failed', { error: err.message });
          toast.error('Audio stream refresh failed. Please pause and resume listening.');
        } finally {
          recorderRotationPendingRef.current = false;
        }
      };

      const initialRecorders = startRecorders();

      // Handle stream ending (user stops sharing tab)
      if (displayAudioTracks.length > 0) {
        displayAudioTracks[0].onended = () => {
          log.warn('CAPTURE', 'Display audio track ended (user stopped sharing tab)');
          stopCapture();
          toast('Tab sharing ended', { icon: '⏹️' });
        };
      }

      captureActiveRef.current = true;
      setIsCapturing(true);
      log.info('CAPTURE', '✅ Audio capture started successfully', {
        hasMic: !!initialRecorders.recorderInt,
        hasTab: !!initialRecorders.recorderCand,
      });

      // Start timer
      timerRef.current = setInterval(() => {
        setElapsedSeconds(prev => prev + 1);
      }, 1000);
      recorderRotationTimerRef.current = setInterval(rotateRecorders, 210000);

    } catch (err) {
      log.error('CAPTURE', 'Failed to start audio capture', {
        name: err.name,
        message: err.message,
        stack: err.stack?.split('\n')[1]?.trim() || 'none',
      });
      if (err.name === 'NotAllowedError') {
        toast.error('Screen sharing was denied.');
      } else {
        toast.error('Failed to capture audio: ' + err.message);
      }
    }
  };

  const stopCapture = () => {
    captureActiveRef.current = false;
    log.info('CAPTURE', '⏹️ Stopping audio capture', {
      totalChunks: { ...audioChunkCountRef.current },
      elapsedSeconds,
    });

    if (mediaRecorderRef.current) {
      if (mediaRecorderRef.current.recorderInt && mediaRecorderRef.current.recorderInt.state !== 'inactive') {
        log.info('CAPTURE', 'Stopping interviewer recorder', { state: mediaRecorderRef.current.recorderInt.state });
        mediaRecorderRef.current.recorderInt.stop();
      }
      if (mediaRecorderRef.current.recorderCand && mediaRecorderRef.current.recorderCand.state !== 'inactive') {
        log.info('CAPTURE', 'Stopping candidate recorder', { state: mediaRecorderRef.current.recorderCand.state });
        mediaRecorderRef.current.recorderCand.stop();
      }
    }
    if (mediaStreamRef.current) {
      if (mediaStreamRef.current.displayStream) {
        const trackCount = mediaStreamRef.current.displayStream.getTracks().length;
        mediaStreamRef.current.displayStream.getTracks().forEach(t => t.stop());
        log.info('CAPTURE', 'Display stream tracks stopped', { trackCount });
      }
      if (mediaStreamRef.current.micStream) {
        const trackCount = mediaStreamRef.current.micStream.getTracks().length;
        mediaStreamRef.current.micStream.getTracks().forEach(t => t.stop());
        log.info('CAPTURE', 'Mic stream tracks stopped', { trackCount });
      }
      if (mediaStreamRef.current.audioContext) {
        mediaStreamRef.current.audioContext.close();
        log.info('CAPTURE', 'AudioContext closed');
      }
      mediaStreamRef.current = null;
    }
    if (socketRef.current) {
      log.ws('EMIT', 'stop-session', { socketId: socketRef.current.id });
      socketRef.current.emit('stop-session');
    }
    setIsCapturing(false);
    clearInterval(timerRef.current);
    clearInterval(recorderRotationTimerRef.current);
    recorderRotationPendingRef.current = false;
  };

  const handlePauseSession = () => {
    log.info('UI', 'Pause session button clicked');
    setShowPauseConfirm(true);
  };

  const confirmPauseSession = () => {
    log.info('UI', 'Pause session confirmed');
    setShowPauseConfirm(false);
    stopCapture();
  };

  const handleEndSession = () => {
    log.info('UI', 'End session button clicked');
    setShowConfirm(true);
  };

  const confirmEndSession = async () => {
    log.info('UI', '🔚 End session confirmed — starting shutdown sequence', { sessionId: id });
    setShowConfirm(false);
    toast.loading('Ending session and processing final transcript...', { id: 'report' });

    // 1. Stop capture — triggers final STT flush on the backend
    stopCapture();

    // 2. Wait for backend 'session-ended' event
    log.info('UI', 'Waiting for backend session-ended event (timeout: 10s)...');
    const waitStartMs = Date.now();
    await new Promise((resolve) => {
      const timeout = setTimeout(() => {
        log.warn('UI', 'session-ended wait timed out after 10s');
        resolve();
      }, 10000);
      const socket = socketRef.current;
      if (socket?.connected) {
        socket.once('session-ended', () => {
          const waitMs = Date.now() - waitStartMs;
          log.info('UI', 'session-ended received from backend', { waitMs });
          clearTimeout(timeout);
          resolve();
        });
      } else {
        log.warn('UI', 'Socket not connected — falling back to 3s delay');
        clearTimeout(timeout);
        setTimeout(resolve, 3000);
      }
    });

    toast.loading('Generating final AI report... This may take a minute.', { id: 'report' });

    // 3. Call the report API
    log.info('UI', 'Requesting report generation via API', { sessionId: id });
    const reportStartMs = Date.now();
    try {
      await api.post(`/sessions/${id}/report`);
      const reportDurationMs = Date.now() - reportStartMs;
      log.info('UI', '✅ Report generated successfully', { sessionId: id, durationMs: reportDurationMs });
      toast.success('Report generated!', { id: 'report' });
      navigate(`/session/${id}/report`);
    } catch (err) {
      const reportDurationMs = Date.now() - reportStartMs;
      log.error('UI', 'Report generation failed', {
        sessionId: id,
        durationMs: reportDurationMs,
        status: err.response?.status,
        message: err.response?.data?.message || err.message,
      });
      const msg = err.response?.data?.message || 'Failed to generate report.';
      toast.error(msg + ' You can retry from the dashboard.', { id: 'report' });
      navigate('/');
    }
  };

  const requestSuggestion = () => {
    if (socketRef.current?.connected) {
      log.ws('EMIT', 'request-suggestion', { socketId: socketRef.current.id });
      socketRef.current.emit('request-suggestion');
    } else {
      log.warn('SOCKET', 'Cannot emit request-suggestion — socket not connected');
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
