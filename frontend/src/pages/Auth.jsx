import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { authAPI } from '../services/api';
import "../styles/Auth.css";
import { FiArrowLeft } from "react-icons/fi";
import { GoogleLogin } from '@react-oauth/google';

// Set at build time via VITE_GOOGLE_CLIENT_ID in frontend/.env
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

// Shared inline styles kept as constants so the render stays readable.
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
const primaryButtonStyle = (loading) => ({
  width: '100%',
  padding: '12px',
  backgroundColor: loading ? '#8e8e8e' : '#007bff',
  color: 'white',
  border: 'none',
  borderRadius: '6px',
  fontSize: '16px',
  fontWeight: '600',
  cursor: loading ? 'not-allowed' : 'pointer',
  marginBottom: '20px',
});
const linkButtonStyle = {
  background: 'none',
  width: 'fit-content',
  border: 'none',
  color: '#007bff',
  cursor: 'pointer',
  textDecoration: 'underline',
  fontSize: '14px',
  outline: 'none',
};

export default function Auth({ onNavigate }) {
  // mode: 'login' | 'signup' | 'verify' | 'forgot' | 'reset'
  const [mode, setMode] = useState('login');
  const [accountType, setAccountType] = useState('user'); // user | agency_talent
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  // Email carried between related steps (signup→verify, forgot→reset, or login→verify)
  const [pendingEmail, setPendingEmail] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const { login, register, verifyEmail, resendVerification, passwordResetRequest, passwordResetConfirm, googleSignin } = useAuth();

  const handleGoogleSuccess = async (response) => {
    resetTransientState();
    setLoading(true);
    try {
      const result = await googleSignin(response.credential);
      if (!result.success) {
        setError(result.error || 'Google sign-in failed');
      }
      // On success, useAuth.setUser fires and App swaps to the feed.
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleError = () => {
    setError('Google sign-in was cancelled or failed. Try again.');
  };

  const resetTransientState = () => {
    setError('');
    setInfo('');
  };

  const clearFormState = () => {
    setUsername('');
    setEmail('');
    setPassword('');
    setPasswordConfirm('');
    setInviteCode('');
    setOtpCode('');
    setNewPassword('');
    setNewPasswordConfirm('');
  };

  const switchMode = (nextMode) => {
    resetTransientState();
    clearFormState();
    setPendingEmail('');
    setMode(nextMode);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    resetTransientState();
    setLoading(true);
    try {
      if (mode === 'login') {
        const result = await login(username, password);
        if (!result.success) {
          // Server signals unverified email via serializer error data.
          const nested = result.error || '';
          const data = result?.data || {};
          const isUnverified = Boolean(
            data.email_not_verified ||
            (Array.isArray(data.email_not_verified) && data.email_not_verified.length) ||
            /verify your email/i.test(nested)
          );
          if (isUnverified) {
            const inferredEmail = Array.isArray(data.email) ? data.email[0] : (data.email || '');
            setPendingEmail(inferredEmail || (username.includes('@') ? username : ''));
            setInfo('Please verify your email to continue. Enter the code we sent to your inbox.');
            setMode('verify');
          } else {
            setError(result.error || 'Login failed');
          }
        }
      } else if (mode === 'signup') {
        if (password !== passwordConfirm) {
          setError('Passwords do not match');
          return;
        }
        if (accountType === 'user') {
          const result = await register(username, email, password, passwordConfirm);
          if (!result.success) {
            setError(result.error || 'Signup failed');
            return;
          }
          setPendingEmail(email);
          setInfo('Account created. Check your email for a verification link and click it to activate your account.');
          setMode('verify');
        } else if (accountType === 'agency_talent') {
          try {
            await authAPI.registerAgencyTalent(null, email, password, passwordConfirm, inviteCode);
            const loginResult = await login(email, password);
            if (!loginResult.success) setError(loginResult.error || 'Login after signup failed');
          } catch (err) {
            setError(err.message || 'Agency talent signup failed');
          }
        }
      } else if (mode === 'verify') {
        // Link-based flow: nothing to submit. Users verify by clicking the
        // link in their email; the "Resend link" button below is the only
        // interaction here.
        return;
      } else if (mode === 'forgot') {
        if (!email) {
          setError('Enter your account email.');
          return;
        }
        const result = await passwordResetRequest(email);
        if (!result.success) {
          setError(result.error || 'Could not send reset code');
          return;
        }
        setPendingEmail(email);
        setInfo('If an account exists for that email, a 6-digit code has been sent.');
        setOtpCode('');
        setNewPassword('');
        setNewPasswordConfirm('');
        setMode('reset');
      } else if (mode === 'reset') {
        if (!otpCode || otpCode.length !== 6) {
          setError('Enter the 6-digit code from your email.');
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
        const result = await passwordResetConfirm(pendingEmail, otpCode, newPassword, newPasswordConfirm);
        if (!result.success) {
          setError(result.error || 'Reset failed');
          return;
        }
        setInfo('Password reset. Please log in with your new password.');
        clearFormState();
        setPendingEmail('');
        setMode('login');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    resetTransientState();
    if (!pendingEmail) {
      setError('No pending email to resend to.');
      return;
    }
    setLoading(true);
    try {
      const result = await resendVerification(pendingEmail);
      if (!result.success) {
        setError(result.error || 'Could not resend link');
      } else {
        setInfo('A new verification link has been sent (if you weren’t rate-limited).');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendResetCode = async () => {
    resetTransientState();
    if (!pendingEmail) {
      setError('No pending email to resend to.');
      return;
    }
    setLoading(true);
    try {
      const result = await passwordResetRequest(pendingEmail);
      if (!result.success) {
        setError(result.error || 'Could not resend code');
      } else {
        setInfo('If an account exists for that email, a new code has been sent.');
      }
    } finally {
      setLoading(false);
    }
  };

  const heading = {
    login: 'Login',
    signup: 'Create Account',
    verify: 'Verify Email',
    forgot: 'Forgot Password',
    reset: 'Reset Password',
  }[mode];

  const submitLabel = {
    login: 'Login',
    signup: 'Create Account',
    verify: 'Verify',
    forgot: 'Send Code',
    reset: 'Reset Password',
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
          overflow: 'auto',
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
          <button className="back-button" onClick={() => onNavigate()}>
            <FiArrowLeft size={20} />
          </button>

          <h1 style={{ fontSize: '32px', textAlign: 'center', marginBottom: '10px', color: '#e0e0e0' }}>
            Welcome to <span style={{ color: '#007bff' }}>Portfolio!</span>
          </h1>

          <h1 style={{ marginBottom: '20px', textAlign: 'center', fontSize: '28px', color: '#e0e0e0' }}>
            {heading}
          </h1>

          {mode === 'signup' && (
            <div style={{ marginBottom: '20px' }}>
              <label style={labelStyle}>Account Type</label>
              <select
                aria-label="account-type"
                value={accountType}
                onChange={(e) => {
                  setAccountType(e.target.value);
                  clearFormState();
                  resetTransientState();
                }}
                style={inputStyle}
              >
                <option value="user">User</option>
                <option value="agency_talent">Agency Talent</option>
              </select>
              <p style={{ fontSize: '12px', color: '#888', marginTop: '6px' }}>
                Public sign-up creates a User account. Upgrade later to become a Talent or Agency.
              </p>
            </div>
          )}

          {error && (
            <div role="alert" style={{
              backgroundColor: 'rgb(97, 44, 44)',
              color: 'rgb(247, 78, 78)',
              padding: '12px',
              borderRadius: '6px',
              marginBottom: '16px',
              fontSize: '14px',
            }}>
              {error}
            </div>
          )}
          {info && (
            <div role="status" style={{
              backgroundColor: 'rgb(30, 60, 90)',
              color: 'rgb(160, 200, 255)',
              padding: '12px',
              borderRadius: '6px',
              marginBottom: '16px',
              fontSize: '14px',
            }}>
              {info}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {/* Login: username or email */}
            {mode === 'login' && (
              <div style={{ marginBottom: '20px' }}>
                <label htmlFor="username" style={labelStyle}>Username or Email</label>
                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  style={inputStyle}
                  placeholder="Enter username or email"
                />
              </div>
            )}

            {/* Signup: username (except agency_talent auto-generates) */}
            {mode === 'signup' && accountType !== 'agency_talent' && (
              <div style={{ marginBottom: '20px' }}>
                <label htmlFor="username" style={labelStyle}>Username</label>
                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  style={inputStyle}
                  placeholder="Choose a username"
                />
              </div>
            )}

            {/* Signup: email */}
            {mode === 'signup' && (
              <div style={{ marginBottom: '20px' }}>
                <label htmlFor="email" style={labelStyle}>Email</label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  style={inputStyle}
                  placeholder="Enter your email"
                />
              </div>
            )}

            {/* Forgot: email */}
            {mode === 'forgot' && (
              <div style={{ marginBottom: '20px' }}>
                <label htmlFor="email" style={labelStyle}>Account Email</label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  style={inputStyle}
                  placeholder="you@example.com"
                />
              </div>
            )}

            {/* Verify: link-based flow, no code input */}
            {mode === 'verify' && (
              <div style={{ marginBottom: '20px', color: '#b0b0b0', fontSize: '14px', lineHeight: 1.5 }}>
                We&apos;ve sent a verification link to{' '}
                <strong style={{ color: '#e0e0e0' }}>{pendingEmail}</strong>.
                Open your inbox and click the link to activate your account. Once verified you&apos;ll be logged in automatically.
              </div>
            )}

            {/* Reset: email confirmation + OTP */}
            {mode === 'reset' && (
              <>
                <div style={{ marginBottom: '20px' }}>
                  <label htmlFor="pendingEmail" style={labelStyle}>Email</label>
                  <input
                    id="pendingEmail"
                    type="email"
                    value={pendingEmail}
                    onChange={(e) => setPendingEmail(e.target.value)}
                    required
                    style={inputStyle}
                    placeholder="Email you're resetting"
                  />
                </div>
                <div style={{ marginBottom: '20px' }}>
                  <label htmlFor="otpCode" style={labelStyle}>6-digit code</label>
                  <input
                    id="otpCode"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    required
                    style={{ ...inputStyle, letterSpacing: '0.4em', textAlign: 'center' }}
                    placeholder="000000"
                  />
                </div>
              </>
            )}

            {/* Password (login + signup) */}
            {(mode === 'login' || mode === 'signup') && (
              <div style={{ marginBottom: '20px' }}>
                <label htmlFor="password" style={labelStyle}>Password</label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  style={inputStyle}
                  placeholder="Enter your password"
                />
              </div>
            )}

            {/* Confirm password (signup) */}
            {mode === 'signup' && (
              <div style={{ marginBottom: '20px' }}>
                <label htmlFor="passwordConfirm" style={labelStyle}>Confirm Password</label>
                <input
                  id="passwordConfirm"
                  type="password"
                  value={passwordConfirm}
                  onChange={(e) => setPasswordConfirm(e.target.value)}
                  required
                  style={inputStyle}
                  placeholder="Confirm your password"
                />
              </div>
            )}

            {/* Reset: new password + confirm */}
            {mode === 'reset' && (
              <>
                <div style={{ marginBottom: '20px' }}>
                  <label htmlFor="newPassword" style={labelStyle}>New Password</label>
                  <input
                    id="newPassword"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    style={inputStyle}
                    placeholder="At least 8 characters"
                  />
                </div>
                <div style={{ marginBottom: '20px' }}>
                  <label htmlFor="newPasswordConfirm" style={labelStyle}>Confirm New Password</label>
                  <input
                    id="newPasswordConfirm"
                    type="password"
                    value={newPasswordConfirm}
                    onChange={(e) => setNewPasswordConfirm(e.target.value)}
                    required
                    style={inputStyle}
                    placeholder="Re-enter new password"
                  />
                </div>
              </>
            )}

            {/* Agency talent invite code */}
            {mode === 'signup' && accountType === 'agency_talent' && (
              <div style={{ marginBottom: '20px' }}>
                <label htmlFor="inviteCode" style={labelStyle}>Agency Invite Code</label>
                <input
                  id="inviteCode"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  required
                  style={inputStyle}
                  placeholder="Enter your agency invite code"
                />
              </div>
            )}

            {mode !== 'verify' && (
              <button type="submit" disabled={loading} style={primaryButtonStyle(loading)}>
                {loading ? 'Please wait...' : submitLabel}
              </button>
            )}
          </form>

          {/* Google Sign-in — only in login/signup modes and only when configured. */}
          {(mode === 'login' || mode === 'signup') && GOOGLE_CLIENT_ID && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%', color: '#888', fontSize: '12px' }}>
                <div style={{ flex: 1, height: '1px', background: '#3a3a3a' }} />
                <span>OR</span>
                <div style={{ flex: 1, height: '1px', background: '#3a3a3a' }} />
              </div>
              <div style={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
                <GoogleLogin
                  onSuccess={handleGoogleSuccess}
                  onError={handleGoogleError}
                  useOneTap={false}
                  text={mode === 'signup' ? 'signup_with' : 'signin_with'}
                  theme="filled_black"
                  size="large"
                  shape="rectangular"
                />
              </div>
            </div>
          )}

          {/* Bottom links vary per mode */}
          <div style={{
            display: 'flex',
            textAlign: 'center',
            fontSize: '14px',
            color: '#b0b0b0',
            justifyContent: 'center',
            alignItems: 'center',
            flexDirection: 'column',
            gap: '10px',
          }}>
            {mode === 'login' && (
              <>
                <button onClick={() => switchMode('forgot')} style={linkButtonStyle}>
                  Forgot password?
                </button>
                <div>
                  Don&apos;t have an account?{' '}
                  <button onClick={() => switchMode('signup')} style={linkButtonStyle}>
                    Sign up
                  </button>
                </div>
              </>
            )}
            {mode === 'signup' && (
              <div>
                Already have an account?{' '}
                <button onClick={() => switchMode('login')} style={linkButtonStyle}>
                  Login
                </button>
              </div>
            )}
            {mode === 'verify' && (
              <>
                <button onClick={handleResendVerification} disabled={loading} style={linkButtonStyle}>
                  Resend link
                </button>
                <button onClick={() => switchMode('login')} style={linkButtonStyle}>
                  Back to login
                </button>
              </>
            )}
            {mode === 'forgot' && (
              <button onClick={() => switchMode('login')} style={linkButtonStyle}>
                Back to login
              </button>
            )}
            {mode === 'reset' && (
              <>
                <button onClick={handleResendResetCode} disabled={loading} style={linkButtonStyle}>
                  Resend code
                </button>
                <button onClick={() => switchMode('login')} style={linkButtonStyle}>
                  Back to login
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
