import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import "../styles/Auth.css";
import { FiArrowLeft } from "react-icons/fi";

const inputStyle = {
  width: '100%',
  padding: '12px',
  border: '1px solid #555',
  borderRadius: '6px',
  fontSize: '16px',
  boxSizing: 'border-box',
  backgroundColor: '#2a2a2a',
  color: '#e0e0e0',
};

const labelStyle = {
  display: 'block',
  marginBottom: '8px',
  fontSize: '14px',
  fontWeight: '500',
  color: '#b0b0b0',
};

const linkButtonStyle = {
  background: 'none',
  border: 'none',
  color: '#4da3ff',
  cursor: 'pointer',
  fontSize: '14px',
  padding: 0,
  textDecoration: 'underline',
};

export default function AdminAuth({ onBack, onLoggedIn }) {
  // mode: 'login' | 'forgot' | 'reset'
  const [mode, setMode] = useState('login');

  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [password, setPassword] = useState('');

  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');

  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const {
    adminLogin,
    adminPasswordResetRequest,
    adminPasswordResetConfirm,
  } = useAuth();

  const switchMode = (next) => {
    setError('');
    setInfo('');
    setMode(next);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const result = await adminLogin(usernameOrEmail, password);
        if (!result.success) {
          setError(result.error || 'Admin login failed');
        } else if (onLoggedIn) {
          onLoggedIn();
        }
      } else if (mode === 'forgot') {
        if (!resetEmail) {
          setError('Email is required.');
          return;
        }
        const result = await adminPasswordResetRequest(resetEmail);
        if (!result.success) {
          setError(result.error || 'Could not send reset code.');
        } else {
          setError('');
          setMode('reset');
          setInfo('If an admin account exists for that email, a reset code has been sent.');
        }
      } else if (mode === 'reset') {
        if (!resetEmail || !resetCode || !newPassword || !newPasswordConfirm) {
          setError('All fields are required.');
          return;
        }
        if (newPassword !== newPasswordConfirm) {
          setError('Passwords do not match.');
          return;
        }
        if (newPassword.length < 8) {
          setError('Password must be at least 8 characters.');
          return;
        }
        const result = await adminPasswordResetConfirm(
          resetEmail, resetCode, newPassword, newPasswordConfirm,
        );
        if (!result.success) {
          setError(result.error || 'Password reset failed.');
        } else {
          setResetCode('');
          setNewPassword('');
          setNewPasswordConfirm('');
          setError('');
          setMode('login');
          setInfo('Password reset. Please log in with your new password.');
        }
      }
    } catch (err) {
      setError(err.message || 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  const title = { login: 'Admin Login', forgot: 'Forgot Password', reset: 'Reset Password' }[mode];
  const subtitle = {
    login: 'Only admin accounts can log in here.',
    forgot: 'Enter your admin email to receive a reset code.',
    reset: 'Enter the code from your email and choose a new password.',
  }[mode];
  const submitLabel = {
    login: loading ? 'Logging in...' : 'Login',
    forgot: loading ? 'Sending...' : 'Send Code',
    reset: loading ? 'Resetting...' : 'Reset Password',
  }[mode];

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: '#000000',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
      }}
    >
      <div
        style={{
          height: '100vh',
          width: '390px',
          maxWidth: '100%',
          borderRadius: '30px',
          display: 'flex',
          flexDirection: 'column',
          background: '#1f1f1f',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            alignContent: 'center',
            justifyContent: 'center',
            display: 'flex',
            flexDirection: 'column',
            padding: '40px 20px',
            backgroundColor: '#1f1f1f',
            borderRadius: '12px',
            width: '90%',
            maxWidth: '400px',
          }}
        >

          <button
            className="back-button"
            onClick={() => (mode === 'login' ? onBack?.() : switchMode('login'))}
          >
            <FiArrowLeft size={20} />
          </button>

          <h1
            style={{
              fontSize: '28px',
              textAlign: 'center',
              marginBottom: '10px',
              color: '#e0e0e0',
            }}
          >
            {title}
          </h1>
          <p style={{ color: '#b0b0b0', textAlign: 'center', marginBottom: '20px' }}>
            {subtitle}
          </p>

          {error && (
            <div
              style={{
                backgroundColor: 'rgb(97, 44, 44)',
                color: 'rgb(247, 78, 78)',
                padding: '12px',
                borderRadius: '6px',
                marginBottom: '20px',
                fontSize: '14px',
              }}
            >
              {error}
            </div>
          )}
          {info && !error && (
            <div
              style={{
                backgroundColor: 'rgb(30, 74, 44)',
                color: 'rgb(120, 220, 150)',
                padding: '12px',
                borderRadius: '6px',
                marginBottom: '20px',
                fontSize: '14px',
              }}
            >
              {info}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {mode === 'login' && (
              <>
                <div style={{ marginBottom: '20px' }}>
                  <label htmlFor="username" style={labelStyle}>Username or Email</label>
                  <input
                    id="username"
                    type="text"
                    value={usernameOrEmail}
                    onChange={(e) => setUsernameOrEmail(e.target.value)}
                    required
                    style={inputStyle}
                    placeholder="Enter admin username or email"
                  />
                </div>

                <div style={{ marginBottom: '12px' }}>
                  <label htmlFor="password" style={labelStyle}>Password</label>
                  <input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    style={inputStyle}
                    placeholder="Enter admin password"
                  />
                </div>

                <div style={{ textAlign: 'right', marginBottom: '20px' }}>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    style={linkButtonStyle}
                  >
                    Forgot password?
                  </button>
                </div>
              </>
            )}

            {mode === 'forgot' && (
              <div style={{ marginBottom: '20px' }}>
                <label htmlFor="resetEmail" style={labelStyle}>Email</label>
                <input
                  id="resetEmail"
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  required
                  style={inputStyle}
                  placeholder="admin@example.com"
                />
              </div>
            )}

            {mode === 'reset' && (
              <>
                <div style={{ marginBottom: '20px' }}>
                  <label htmlFor="resetEmailR" style={labelStyle}>Email</label>
                  <input
                    id="resetEmailR"
                    type="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    required
                    style={inputStyle}
                    placeholder="admin@example.com"
                  />
                </div>

                <div style={{ marginBottom: '20px' }}>
                  <label htmlFor="resetCode" style={labelStyle}>Verification code</label>
                  <input
                    id="resetCode"
                    type="text"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    required
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    style={inputStyle}
                    placeholder="6-digit code"
                  />
                </div>

                <div style={{ marginBottom: '20px' }}>
                  <label htmlFor="newPassword" style={labelStyle}>New password</label>
                  <input
                    id="newPassword"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={8}
                    style={inputStyle}
                    placeholder="At least 8 characters"
                  />
                </div>

                <div style={{ marginBottom: '20px' }}>
                  <label htmlFor="newPasswordConfirm" style={labelStyle}>Confirm new password</label>
                  <input
                    id="newPasswordConfirm"
                    type="password"
                    value={newPasswordConfirm}
                    onChange={(e) => setNewPasswordConfirm(e.target.value)}
                    required
                    minLength={8}
                    style={inputStyle}
                    placeholder="Re-enter new password"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              style={{
                width: '100%',
                display: 'inline-block',
                padding: '12px',
                backgroundColor: loading ? '#1e5fb8' : '#007bff',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                fontSize: '16px',
                cursor: loading ? 'not-allowed' : 'pointer',
              }}
            >
              {submitLabel}
            </button>
          </form>

          {mode === 'forgot' && (
            <div style={{ textAlign: 'center', marginTop: '20px' }}>
              <button onClick={() => switchMode('reset')} style={linkButtonStyle}>
                Already have a code? Enter it here
              </button>
            </div>
          )}
          {mode === 'reset' && (
            <div style={{ textAlign: 'center', marginTop: '20px' }}>
              <button onClick={() => switchMode('forgot')} style={linkButtonStyle}>
                Didn't get a code? Send again
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
