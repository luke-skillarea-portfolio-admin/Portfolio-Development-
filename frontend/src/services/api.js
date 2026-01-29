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

  loginAdmin: async (usernameOrEmail, password) => {
    return apiRequest('/auth/login/admin/', {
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

  switchAccountType: async (targetType) => {
    return apiRequest('/auth/account/switch/', {
      method: 'POST',
      body: JSON.stringify({ target_type: targetType })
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

  // Get download URL with watermark
  getDownloadUrl: (videoId) => {
    return `${API_BASE_URL}/auth/videos/${videoId}/download/`;
  },
  // Delete a video (owner only)
  deleteVideo: async (videoId) => {
    const url = `/auth/videos/${videoId}/`;
    const response = await fetch(`${API_BASE_URL}${url}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!response.ok) {
      let msg = 'Failed to delete video';
      try {
        const data = await response.json();
        msg = data?.error || data?.message || msg;
      } catch { /* ignore */ }
      const err = new Error(msg);
      throw err;
    }
    return true;
  },
};

// Photos API functions
export const photosAPI = {
  // Upload multiple images (up to 5)
  uploadPhotos: async (files, title = '', description = '') => {
    const formData = new FormData();
    files.slice(0, 5).forEach((file) => formData.append('images', file));
    formData.append('title', title);
    formData.append('description', description);
    return apiRequestMultipart('/auth/photos/upload/', formData);
  },
  // Delete a photo post (owner only)
  deletePost: async (postId) => {
    const url = `/auth/photos/posts/${postId}/`;
    const response = await fetch(`${API_BASE_URL}${url}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!response.ok) {
      let msg = 'Failed to delete post';
      try {
        const data = await response.json();
        msg = data?.error || data?.message || msg;
      } catch { void 0; }
      const err = new Error(msg);
      throw err;
    }
    return true;
  },
};

// Unified Posts API
export const postsAPI = {
  getFeed: async () => {
    const data = await apiRequest('/auth/posts/feed/');
    return data;
  },
};

// Post Reports API functions
export const postReportsAPI = {
  // Submit a post report
  submitReport: async (videoId, reason, note = null) => {
    return apiRequest('/auth/post-reports/', {
      method: 'POST',
      body: JSON.stringify({
        video_id: videoId,
        reason,
        note,
      }),
    });
  },

  // Get all post reports (admin only)
  getAdminReports: async () => {
    return apiRequest('/auth/post-reports/admin/');
  },

  // Update post report status (admin only)
  updateReportStatus: async (reportId, status) => {
    return apiRequest(`/auth/post-reports/${reportId}/status/`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
};

// Favorites API functions
export const favoritesAPI = {
  // Toggle favorite (add or remove)
  toggleFavorite: async (videoId) => {
    return apiRequest('/auth/favorites/toggle/', {
      method: 'POST',
      body: JSON.stringify({ video_id: videoId }),
    });
  },

  // Get user's favorites
  getMyFavorites: async () => {
    return apiRequest('/auth/favorites/my/');
  },

  // Check if video is favorited
  checkFavorite: async (videoId) => {
    return apiRequest(`/auth/favorites/check/${videoId}/`);
  },
};

// Groups API functions
export const groupsAPI = {
  // Get all groups user is a member of
  getMyGroups: async () => {
    return apiRequest('/auth/groups/');
  },

  // Create a new group
  createGroup: async (name, description = '') => {
    return apiRequest('/auth/groups/create/', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    });
  },

  // Get group details
  getGroupDetail: async (groupId) => {
    return apiRequest(`/auth/groups/${groupId}/`);
  },

  // Get group messages
  getGroupMessages: async (groupId) => {
    return apiRequest(`/auth/groups/${groupId}/messages/`);
  },

  // Send message to group
  sendGroupMessage: async (groupId, content) => {
    return apiRequest(`/auth/groups/${groupId}/send/`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    });
  },

  // Get invite link (admin only)
  getInviteLink: async (groupId) => {
    return apiRequest(`/auth/groups/${groupId}/invite-link/`);
  },

  // Join group by invite code
  joinByInvite: async (inviteCode) => {
    return apiRequest('/auth/groups/join/', {
      method: 'POST',
      body: JSON.stringify({ invite_code: inviteCode }),
    });
  },

  // Get pending members (admin only)
  getPendingMembers: async (groupId) => {
    return apiRequest(`/auth/groups/${groupId}/pending/`);
  },

  // Admit pending member (admin only)
  admitMember: async (groupId, userId) => {
    return apiRequest(`/auth/groups/${groupId}/admit/${userId}/`, {
      method: 'POST',
    });
  },

  // Remove member (admin only)
  removeMember: async (groupId, userId) => {
    return apiRequest(`/auth/groups/${groupId}/remove/${userId}/`, {
      method: 'DELETE',
    });
  },

  // Make member admin (admin only)
  makeAdmin: async (groupId, userId) => {
    return apiRequest(`/auth/groups/${groupId}/make-admin/${userId}/`, {
      method: 'POST',
    });
  },

  // Leave group
  leaveGroup: async (groupId) => {
    return apiRequest(`/auth/groups/${groupId}/leave/`, {
      method: 'POST',
    });
  },

  // Add members directly (admin only)
  addMembers: async (groupId, userIds) => {
    return apiRequest(`/auth/groups/${groupId}/add-members/`, {
      method: 'POST',
      body: JSON.stringify({ user_ids: userIds }),
    });
  },
};
