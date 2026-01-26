export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';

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

// Helper for multipart/form-data requests (do NOT set Content-Type manually)
async function apiRequestMultipart(endpoint, formData, options = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  const config = {
    method: 'POST',
    ...options,
    body: formData,
    credentials: 'include',
  };

  const response = await fetch(url, config);
  const data = await response.json();

  if (!response.ok) {
    const error = new Error(data?.error || data?.message || 'Something went wrong');
    error.data = data;
    throw error;
  }

  return data;
}

// Auth API functions
export const authAPI = {
  registerUser: async (username, email, password, passwordConfirm) => {
    return apiRequest('/auth/register/user/', {
      method: 'POST',
      body: JSON.stringify({
        username,
        email,
        password,
        password_confirm: passwordConfirm,
      }),
    });
  },

  registerTalent: async (username, email, password, passwordConfirm) => {
    return apiRequest('/auth/register/talent/', {
      method: 'POST',
      body: JSON.stringify({
        username,
        email,
        password,
        password_confirm: passwordConfirm,
      }),
    });
  },

  registerAgency: async (username, email, password, passwordConfirm) => {
    return apiRequest('/auth/register/agency/', {
      method: 'POST',
      body: JSON.stringify({
        username,
        email,
        password,
        password_confirm: passwordConfirm,
      }),
    });
  },

  registerAgencyTalent: async (agencyId, email, password, passwordConfirm) => {
    return apiRequest('/auth/register/agency-talent/', {
      method: 'POST',
      body: JSON.stringify({
        agency_id: agencyId,
        email,
        password,
        password_confirm: passwordConfirm,
      }),
    });
  },

  getAgencies: async () => {
    return apiRequest('/auth/agencies/');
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

// Profile Reports API functions
export const reportsAPI = {
  // Submit a profile report
  submitReport: async (reportedUsername, reason, note = null) => {
    return apiRequest('/auth/reports/', {
      method: 'POST',
      body: JSON.stringify({
        reported_username: reportedUsername,
        reason,
        note,
      }),
    });
  },

  // Get reports submitted by the current user
  getMyReports: async () => {
    return apiRequest('/auth/reports/my/');
  },

  // Get all reports (admin only)
  getAdminReports: async () => {
    return apiRequest('/auth/reports/admin/');
  },

  // Update report status (admin only)
  updateReportStatus: async (reportId, status) => {
    return apiRequest(`/auth/reports/${reportId}/status/`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
};

// Messages API functions
export const messagesAPI = {
  getConversations: async () => {
    return apiRequest('/auth/messages/conversations/');
  },

  createOrGetConversation: async (participantId) => {
    return apiRequest('/auth/messages/conversations/create/', {
      method: 'POST',
      body: JSON.stringify({
        participant_id: participantId,
      }),
    });
  },

  getConversationMessages: async (conversationId) => {
    return apiRequest(`/auth/messages/conversations/${conversationId}/messages/`);
  },

  sendMessage: async (conversationId, content) => {
    return apiRequest(`/auth/messages/conversations/${conversationId}/send/`, {
      method: 'POST',
      body: JSON.stringify({
        content: content,
      }),
    });
  },

  markMessageRead: async (messageId) => {
    return apiRequest(`/auth/messages/messages/${messageId}/read/`, {
      method: 'PATCH',
    });
  },

  getUsers: async () => {
    return apiRequest('/auth/users/');
  },
};

// Videos API functions
export const videosAPI = {
  uploadVideo: async (file, title = '', description = '') => {
    const formData = new FormData();
    formData.append('video', file);
    formData.append('title', title);
    formData.append('description', description);
    return apiRequestMultipart('/auth/videos/upload/', formData);
  },

  getFeedVideos: async () => {
    return apiRequest('/auth/videos/feed/');
  },

  getMyVideos: async () => {
    return apiRequest('/auth/videos/my/');
  },
};
