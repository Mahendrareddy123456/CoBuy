import axios from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

let onSessionExpired = null;
let refreshPromise = null;

export function registerSessionExpiredHandler(callback) {
  onSessionExpired = callback;
}

const SKIP_REFRESH_PATHS = [
  '/auth/login',
  '/auth/admin/login',
  '/auth/signup',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email',
];

function normalizeError(error) {
  return {
    status: error.response?.status ?? 0,
    code: error.response?.data?.error?.code ?? 'NETWORK_ERROR',
    message:
      error.response?.data?.error?.message ||
      error.message ||
      'Unable to reach server. Please try again.',
    details: error.response?.data?.error?.details ?? null,
  };
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config || {};
    const status = error.response?.status;
    const url = originalRequest.url || '';
    const shouldSkip = SKIP_REFRESH_PATHS.some((path) => url.includes(path));

    if (status === 401 && !originalRequest._retried && !shouldSkip) {
      originalRequest._retried = true;
      try {
        if (!refreshPromise) {
          refreshPromise = apiClient.post('/auth/refresh').finally(() => {
            refreshPromise = null;
          });
        }
        await refreshPromise;
        return apiClient(originalRequest);
      } catch (refreshError) {
        onSessionExpired?.();
        return Promise.reject(normalizeError(refreshError));
      }
    }

    return Promise.reject(normalizeError(error));
  }
);
