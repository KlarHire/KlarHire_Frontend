import axios from 'axios';

const ts = () => new Date().toISOString();

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'https://talentcourt.co.uk/api',
  timeout: 30000,
});

// ── Request interceptor with timing ──────────────────────────────
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('talentcourt_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Stamp start time for duration tracking
  config.metadata = { startTime: Date.now() };
  console.log(`[${ts()}] [UI-API] ➡️  ${config.method?.toUpperCase()} ${config.baseURL}${config.url}`);
  return config;
});

// ── Response interceptor with timing + error logging ─────────────
api.interceptors.response.use(
  (res) => {
    const durationMs = Date.now() - (res.config.metadata?.startTime || Date.now());
    console.log(
      `[${ts()}] [UI-API] ✅ ${res.config.method?.toUpperCase()} ${res.config.url} | ${res.status} | ${durationMs}ms`
    );
    return res;
  },
  (err) => {
    const durationMs = Date.now() - (err.config?.metadata?.startTime || Date.now());
    const status = err.response?.status || 'NETWORK_ERROR';
    const msg = err.response?.data?.message || err.message;
    console.error(
      `[${ts()}] [UI-API] ❌ ${err.config?.method?.toUpperCase()} ${err.config?.url} | ${status} | ${durationMs}ms | ${msg}`
    );
    if (err.response?.status === 401) {
      console.warn(`[${ts()}] [UI-API] 🔒 Unauthorized — clearing token and redirecting to /login`);
      localStorage.removeItem('talentcourt_token');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

export default api;
