import { useState, useEffect, createContext, useContext } from 'react';
import { authAPI } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check if user is logged in on mount
    checkAuth();
  }, []);

  const checkAuth = async () => {
    try {
      const data = await authAPI.getCurrentUser();
      setUser(data.user);
    } catch (error) {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const login = async (usernameOrEmail, password) => {
    try {
      const data = await authAPI.login(usernameOrEmail, password);
      setUser(data.user);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const adminLogin = async (usernameOrEmail, password) => {
    try {
      const data = await authAPI.loginAdmin(usernameOrEmail, password);
      setUser(data.user);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const register = async (username, email, password, passwordConfirm) => {
    try {
      const data = await authAPI.registerUser(username, email, password, passwordConfirm);
      // Do NOT set user here — signup no longer auto-logs in; user must verify email first.
      return { success: true, verificationRequired: !!data.verification_required, email: data.user?.email };
    } catch (error) {
      return { success: false, error: error.message, data: error.data };
    }
  };

  const verifyEmail = async (email, code) => {
    try {
      const data = await authAPI.verifyEmail(email, code);
      // Backend logs the user in on successful verification.
      setUser(data.user);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message, data: error.data };
    }
  };

  const resendVerification = async (email) => {
    try {
      await authAPI.resendVerification(email);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message, data: error.data };
    }
  };

  const passwordResetRequest = async (email) => {
    try {
      await authAPI.passwordResetRequest(email);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message, data: error.data };
    }
  };

  const passwordResetConfirm = async (email, code, newPassword, newPasswordConfirm) => {
    try {
      await authAPI.passwordResetConfirm(email, code, newPassword, newPasswordConfirm);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message, data: error.data };
    }
  };

  const updateBio = async (bio) => {
    try {
      const data = await authAPI.updateBio(bio);
      // The server returns the sanitized bio + full user object — keep the local user in sync.
      if (data?.user) setUser(data.user);
      return { success: true, bio: data?.bio };
    } catch (error) {
      return { success: false, error: error.message, data: error.data };
    }
  };

  const logout = async () => {
    try {
      await authAPI.logout();
      setUser(null);
    } catch (error) {
      console.error('Logout error:', error);
      // Clear user even if logout request fails
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      login,
      adminLogin,
      register,
      logout,
      checkAuth,
      verifyEmail,
      resendVerification,
      passwordResetRequest,
      passwordResetConfirm,
      updateBio,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
