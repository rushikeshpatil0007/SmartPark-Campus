import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, UserRole } from '../types';
import api from '../services/api';

export interface SignupData {
  full_name: string;
  email: string;
  password: string;
  role?: string;
  department?: string;
  vehicle_number?: string;
  phone_number?: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, pass: string) => Promise<boolean>;
  signup: (data: SignupData) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  isAdmin: boolean;
  isSecurity: boolean;
  isFaculty: boolean;
  isStudent: boolean;
  canManageParking: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(localStorage.getItem('campus_parking_token'));
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    const fetchCurrentUser = async () => {
      const savedToken = localStorage.getItem('campus_parking_token');
      if (!savedToken) {
        setIsLoading(false);
        return;
      }
      try {
        const res = await api.get('/auth/me');
        setUser(res.data);
      } catch {
        const savedUser = localStorage.getItem('campus_parking_user');
        if (savedUser) {
          try {
            setUser(JSON.parse(savedUser));
          } catch {
            localStorage.removeItem('campus_parking_token');
            localStorage.removeItem('campus_parking_user');
            setToken(null);
            setUser(null);
          }
        } else {
          localStorage.removeItem('campus_parking_token');
          localStorage.removeItem('campus_parking_user');
          setToken(null);
          setUser(null);
        }
      } finally {
        setIsLoading(false);
      }
    };
    fetchCurrentUser();
  }, []);

  const login = async (email: string, pass: string): Promise<boolean> => {
    try {
      const res = await api.post('/auth/login', { email, password: pass });
      const { access_token, user: loggedUser } = res.data;
      localStorage.setItem('campus_parking_token', access_token);
      localStorage.setItem('campus_parking_user', JSON.stringify(loggedUser));
      setToken(access_token);
      setUser(loggedUser);
      return true;
    } catch (err) {
      console.error('Login error:', err);
      return false;
    }
  };

  const signup = async (data: SignupData): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await api.post('/auth/register', data);
      const { access_token, user: loggedUser } = res.data;
      localStorage.setItem('campus_parking_token', access_token);
      localStorage.setItem('campus_parking_user', JSON.stringify(loggedUser));
      setToken(access_token);
      setUser(loggedUser);
      return { success: true };
    } catch (err: any) {
      console.error('Signup error:', err);
      const errMsg = err?.response?.data?.detail || 'Registration failed. Please check your details.';
      return { success: false, error: errMsg };
    }
  };

  const logout = () => {
    localStorage.removeItem('campus_parking_token');
    localStorage.removeItem('campus_parking_user');
    setToken(null);
    setUser(null);
    window.location.href = '/login';
  };

  const role = user?.role;
  const isAdmin = role === 'admin';
  const isSecurity = role === 'security';
  const isFaculty = role === 'faculty';
  const isStudent = role === 'student';
  const canManageParking = isAdmin || isSecurity;

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        login,
        signup,
        logout,
        isAdmin,
        isSecurity,
        isFaculty,
        isStudent,
        canManageParking,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
