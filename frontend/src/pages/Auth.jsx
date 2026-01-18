import { FcGoogle } from 'react-icons/fc';
import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import "../styles/Auth.css";

export default function Auth() {
  const [isLogin, setIsLogin] = useState(true);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { login, register } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      let result;
      if (isLogin) {
        // Login with username or email
        result = await login(username, password);
      } else {
        // Register
        if (password !== passwordConfirm) {
          setError('Passwords do not match');
          setLoading(false);
          return;
        }
        result = await register(username, email, password, passwordConfirm);
      }

      if (!result.success) {
        setError(result.error || 'An error occurred');
      }
    } catch (err) {
      setError(err.message || 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        height: '100vh',
        width: '390px',
        maxWidth: '100%',
        borderRadius: '30px',
        display: 'flex',
        flexDirection: 'column',
        background: '#000000',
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
          backgroundColor: 'black',
          borderRadius: '12px',
          width: '90%',
          maxWidth: '400px',
        }}
      >
        {/* Welcome Header */}
        <h1
          style={{
            fontFamily: 'times new roman, serif',
            fontSize: '32px',
            textAlign: 'center',
            marginBottom: '10px',
          }}
          >
          Welcome to <span style={{ color: '#007bff' }}>Portfolio!</span>
        </h1>

        {/* Login / Signup Header */}
        <h1 style={{ marginBottom: '30px', textAlign: 'center', fontSize: '28px', fontFamily: 'times new roman, serif' }}>
          {isLogin ? 'Login' : 'Create Account'}
        </h1>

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

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '20px' }}>
            <label
              htmlFor="username"
              style={{
                fontFamily: 'times new roman, serif',
                display: 'block',
                marginBottom: '8px',
                fontSize: '14px',
                fontWeight: '500',
                color: '#494949',
              }}
            >
              {isLogin ? 'Username or Email' : 'Username'}
            </label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              style={{
                fontFamily: 'times new roman, serif',
                width: '100%',
                padding: '12px',
                border: '1px solid #ddd',
                borderRadius: '6px',
                fontSize: '16px',
                boxSizing: 'border-box',
              }}
              placeholder={isLogin ? 'Enter username or email' : 'Choose a username'}
            />
          </div>

          {!isLogin && (
            <div style={{ marginBottom: '20px' }}>
              <label
                htmlFor="email"
                style={{
                  display: 'block',
                  marginBottom: '8px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#333',
                  fontFamily: 'times new roman, serif',
                }}
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                style={{
                  fontFamily: 'times new roman, serif',
                  width: '100%',
                  padding: '12px',
                  border: '1px solid #ddd',
                  borderRadius: '6px',
                  fontSize: '16px',
                  boxSizing: 'border-box',
                }}
                placeholder="Enter your email"
              />
            </div>
          )}

          <div style={{ marginBottom: '20px' }}>
            <label
              htmlFor="password"
              style={{
                display: 'block',
                marginBottom: '8px',
                fontSize: '14px',
                fontWeight: '500',
                color: '#333',
                fontFamily: 'times new roman, serif',
              }}
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              style={{
                fontFamily: 'times new roman, serif',
                width: '100%',
                padding: '12px',
                border: '1px solid #ddd',
                borderRadius: '6px',
                fontSize: '16px',
                boxSizing: 'border-box',
              }}
              placeholder="Enter your password"
            />
          </div>

          {!isLogin && (
            <div style={{ marginBottom: '20px' }}>
              <label
                htmlFor="passwordConfirm"
                style={{
                  display: 'block',
                  marginBottom: '8px',
                  fontSize: '14px',
                  fontWeight: '500',
                  color: '#333',
                  fontFamily: 'times new roman, serif',
                }}
              >
                Confirm Password
              </label>
              <input
                id="passwordConfirm"
                type="password"
                value={passwordConfirm}
                onChange={(e) => setPasswordConfirm(e.target.value)}
                required
                style={{
                  width: '100%',
                  padding: '12px',
                  border: '1px solid #ddd',
                  borderRadius: '6px',
                  fontSize: '16px',
                  boxSizing: 'border-box',
                  fontFamily: 'times new roman, serif',
                }}
                placeholder="Confirm your password"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%',
              padding: '12px',
              backgroundColor: loading ? '#8e8e8e' : '#007bff',
              color: 'white',
              border: 'none',
              borderRadius: '6px',
              fontSize: '16px',
              fontWeight: '600',
              fontFamily: 'times new roman, serif',
              cursor: loading ? 'not-allowed' : 'pointer',
              marginBottom: '20px',
            }}
          >
            {loading ? 'Please wait...' : isLogin ? 'Login' : 'Create Account'}
          </button>
        </form>
        
        <div style={{ display: 'flex', alignItems: 'center', width: '100%' }}>
    
          {/* Left Line */}
          <div style={{ flex: 1, borderBottom: '1px solid #ccc' }}></div>
          
          {/* The Text */}
          <span style={{ padding: '0 10px', fontSize: '14px', color: '#666' }}>
              Login with
          </span>
          
          {/* Right Line */}
          <div style={{ flex: 1, borderBottom: '1px solid #ccc' }}></div>

        </div>

        <div style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
          <button style ={{
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: '10px',
            marginBottom: '10px',
            width: 'fit-content',
            borderRadius: '100px',
            fontSize: '25px',
            }}>
            <FcGoogle/>
          </button>
        </div>

        <div style={{ 
          display: 'flex', 
          textAlign: 'center', 
          fontSize: '14px', 
          color: '#666',
          justifyContent: 'center', 
          alignItems: 'center',
          flexDirection: 'column'
          }}>
          {isLogin ? (
            <>
              Don't have an account?{' '}
              <button
                onClick={() => {
                  setIsLogin(false);
                  setError('');
                  setUsername('');
                  setPassword('');
                  setPasswordConfirm('');
                }}
                style={{
                  background: 'none',
                  width: 'fit-content',
                  border: 'none',
                  color: '#007bff',
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  fontSize: '14px',
                  outline: 'none',
                }}
              >
                Sign up
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                onClick={() => {
                  setIsLogin(true);
                  setError('');
                  setEmail('');
                  setPasswordConfirm('');
                }}
                style={{
                  background: 'none',
                  width: 'fit-content',
                  border: 'none',
                  color: '#007bff',
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  fontSize: '14px',
                  outline: 'none',
                }}
              >
                Login
              </button>
            </>
          )}
        </div>

      </div>
    </div>
  );
}
