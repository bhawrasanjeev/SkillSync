import { apiGet, apiPost } from './apiClient.js';

/**
 * Authentication API service using same-origin HttpOnly session cookies.
 */
export const authService = {
  getMe(options = {}) {
    return apiGet('/auth/me', options);
  },

  signup({ name, email, password }) {
    return apiPost('/auth/signup', { name, email, password });
  },

  login({ email, password }) {
    return apiPost('/auth/login', { email, password });
  },

  logout() {
    return apiPost('/auth/logout');
  },
};
