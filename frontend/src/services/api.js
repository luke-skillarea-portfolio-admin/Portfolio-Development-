const API_BASE_URL = 'http://localhost:8000/api';

// Helper function to make API requests
async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  const config = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    credentials: 'include', // Important for session cookies
  };

  const response = await fetch(url, config);
  const data = await response.json();

  if (!response.ok) {
    // Extract error message from Django REST Framework error format
    let errorMessage = 'Something went wrong';
    
    if (data.message) {
      errorMessage = data.message;
    } else if (data.error) {
      errorMessage = data.error;
    } else if (typeof data === 'object') {
      // Handle DRF serializer errors (can be nested)
      const errorMessages = [];
      for (const key in data) {
        if (Array.isArray(data[key])) {
          errorMessages.push(...data[key]);
        } else if (typeof data[key] === 'string') {
          errorMessages.push(data[key]);
        } else if (typeof data[key] === 'object') {
          // Handle nested errors
          for (const nestedKey in data[key]) {
            if (Array.isArray(data[key][nestedKey])) {
              errorMessages.push(...data[key][nestedKey]);
            }
          }
        }
      }
      if (errorMessages.length > 0) {
        errorMessage = errorMessages.join('. ');
      }
    }
    
    const error = new Error(errorMessage);
    error.data = data;
    throw error;
  }

  return data;
}

// Auth API functions
export const authAPI = {
  register: async (username, email, password, passwordConfirm) => {
    return apiRequest('/auth/register/', {
      method: 'POST',
      body: JSON.stringify({
        username,
        email,
        password,
        password_confirm: passwordConfirm,
      }),
    });
  },

  login: async (usernameOrEmail, password) => {
    return apiRequest('/auth/login/', {
      method: 'POST',
      body: JSON.stringify({
        username_or_email: usernameOrEmail,
        password,
      }),
    });
  },

  logout: async () => {
    return apiRequest('/auth/logout/', {
      method: 'POST',
    });
  },

  getCurrentUser: async () => {
    return apiRequest('/auth/me/');
  },
};
