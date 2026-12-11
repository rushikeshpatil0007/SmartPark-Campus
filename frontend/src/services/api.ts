import axios, { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import {
  MOCK_USERS,
  MOCK_ZONES,
  MOCK_DASHBOARD_SUMMARY,
  MOCK_CAMERAS,
  MOCK_REPORTS_SUMMARY,
} from './mockData';

const api = axios.create({
  baseURL: (import.meta as any).env?.VITE_API_BASE_URL || '/api',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 8000,
});

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem('campus_parking_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Helper to get or initialize registered users in localStorage for Netlify/standalone mode
const getLocalRegisteredUsers = () => {
  try {
    const raw = localStorage.getItem('campus_parking_registered_users');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveLocalRegisteredUser = (user: any, rawPass: string) => {
  const users = getLocalRegisteredUsers();
  users.push({ ...user, _pass: rawPass });
  localStorage.setItem('campus_parking_registered_users', JSON.stringify(users));
};

// Mock fallback resolver when backend is unreachable or returning 404/502 on static hosting
const resolveMockFallback = (url: string, method: string, data: any): AxiosResponse | null => {
  const cleanUrl = url.replace(/^\/api/, '').split('?')[0];

  // 1. LOGIN
  if (cleanUrl === '/auth/login' && method.toLowerCase() === 'post') {
    const { email, password } = data || {};
    const lowerEmail = (email || '').toLowerCase().trim();

    // Check pre-configured demo credentials
    const demoAccounts: Record<string, { pass: string[]; user: any }> = {
      'admin@campus.edu': {
        pass: ['Admin@123', 'admin123', 'admin'],
        user: MOCK_USERS[0],
      },
      'security@campus.edu': {
        pass: ['Security@123', 'security123', 'security'],
        user: MOCK_USERS[1],
      },
      'prof.sharma@campus.edu': {
        pass: ['Faculty@123', 'faculty123', 'faculty'],
        user: MOCK_USERS[2],
      },
      'alex.student@campus.edu': {
        pass: ['Student@123', 'student123', 'student'],
        user: MOCK_USERS[3],
      },
    };

    if (demoAccounts[lowerEmail]) {
      const match = demoAccounts[lowerEmail].pass.some(
        (p) => p.toLowerCase() === (password || '').toLowerCase()
      );
      if (match) {
        const u = demoAccounts[lowerEmail].user;
        return {
          data: {
            access_token: `mock-token-${u.role}-${Date.now()}`,
            token_type: 'bearer',
            role: u.role,
            user: u,
          },
          status: 200,
          statusText: 'OK',
          headers: {},
          config: {} as any,
        };
      }
    }

    // Check dynamically registered users in localStorage
    const localUsers = getLocalRegisteredUsers();
    const registered = localUsers.find(
      (u: any) => (u.email || '').toLowerCase() === lowerEmail
    );
    if (registered && (registered._pass === password || !registered._pass)) {
      const { _pass, ...cleanUser } = registered;
      return {
        data: {
          access_token: `mock-token-${cleanUser.role}-${Date.now()}`,
          token_type: 'bearer',
          role: cleanUser.role,
          user: cleanUser,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as any,
      };
    }

    // Invalid credentials
    return null;
  }

  // 2. SIGNUP / REGISTER
  if ((cleanUrl === '/auth/register' || cleanUrl === '/auth/signup') && method.toLowerCase() === 'post') {
    const { email, password, full_name, role, department, vehicle_number, phone_number } = data || {};
    const newUser = {
      id: Date.now(),
      email: (email || '').toLowerCase().trim(),
      full_name: full_name || 'Campus Member',
      role: role || 'student',
      department: department || 'General Studies',
      vehicle_number: vehicle_number || null,
      phone_number: phone_number || null,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    saveLocalRegisteredUser(newUser, password);

    return {
      data: {
        access_token: `mock-token-${newUser.role}-${Date.now()}`,
        token_type: 'bearer',
        role: newUser.role,
        user: newUser,
      },
      status: 201,
      statusText: 'Created',
      headers: {},
      config: {} as any,
    };
  }

  // 3. CURRENT USER (/auth/me)
  if (cleanUrl === '/auth/me') {
    const saved = localStorage.getItem('campus_parking_user');
    const user = saved ? JSON.parse(saved) : MOCK_USERS[0];
    return {
      data: user,
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    };
  }

  // 4. DASHBOARD SUMMARY
  if (cleanUrl === '/dashboard/summary') {
    return {
      data: MOCK_DASHBOARD_SUMMARY,
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    };
  }

  // 5. ZONES
  if (cleanUrl === '/zones') {
    return {
      data: MOCK_ZONES,
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    };
  }

  // 6. CCTV
  if (cleanUrl === '/cctv' || cleanUrl.startsWith('/cctv/')) {
    return {
      data: MOCK_CAMERAS,
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    };
  }

  // 7. REPORTS SUMMARY
  if (cleanUrl === '/reports/summary') {
    return {
      data: MOCK_REPORTS_SUMMARY,
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    };
  }

  // 8. GENERIC FALLBACKS FOR LISTS
  if (cleanUrl.startsWith('/sessions') || cleanUrl.startsWith('/slots') || cleanUrl.startsWith('/ai/') || cleanUrl.startsWith('/smart-exit') || cleanUrl.startsWith('/assistance') || cleanUrl.startsWith('/priority') || cleanUrl.startsWith('/alerts') || cleanUrl.startsWith('/devices') || cleanUrl.startsWith('/users')) {
    return {
      data: [],
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    };
  }

  return null;
};

api.interceptors.response.use(
  (response) => response,
  (error) => {
    // If backend is unreachable (Network Error), 404, or 502/503/504 Bad Gateway
    const isUnreachable =
      !error.response ||
      error.response.status === 404 ||
      error.response.status >= 500 ||
      error.code === 'ERR_NETWORK' ||
      error.message?.includes('Network Error');

    if (isUnreachable && error.config) {
      let requestData = error.config.data;
      if (typeof requestData === 'string') {
        try {
          requestData = JSON.parse(requestData);
        } catch {
          // ignore
        }
      }

      const fallback = resolveMockFallback(
        error.config.url || '',
        error.config.method || 'get',
        requestData
      );

      if (fallback) {
        console.warn(`[CampusPark Fallback] Served mock fallback for ${error.config.url}`);
        return Promise.resolve(fallback);
      }
    }

    // 401 handling: only clear session if not a mock token session
    if (error.response?.status === 401) {
      const token = localStorage.getItem('campus_parking_token');
      if (token && !token.startsWith('mock-token-')) {
        localStorage.removeItem('campus_parking_token');
        localStorage.removeItem('campus_parking_user');
        if (window.location.pathname !== '/login') {
          window.location.href = '/login';
        }
      }
    }

    return Promise.reject(error);
  }
);

export default api;
