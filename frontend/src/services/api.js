// In dev, match the page's hostname (localhost or 127.0.0.1) so the cookie set by
// the backend stays same-site with the browser origin. Cross-origin (localhost →
// 127.0.0.1) drops session cookies under SameSite=Lax.
const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);
const defaultApiBaseUrl = isLocalHost
  ? `http://${window.location.hostname}:8000/api`
  : 'https://api.portf4olio.com/api';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || defaultApiBaseUrl;

// Kept in sync with backend settings.MAX_UPLOAD_SIZE / ALLOWED_*_MIME_TYPES.
// Client-side enforcement is UX (fast rejection); the backend is still the source of truth.
export const MAX_UPLOAD_BYTES = 300 * 1024 * 1024; // 300 MB
export const MAX_PHOTOS_PER_POST = 5;
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];
export const ACCEPTED_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-msvideo', 'video/ogg', 'video/x-matroska'];
export const ACCEPT_ATTR = [...ACCEPTED_IMAGE_TYPES, ...ACCEPTED_VIDEO_TYPES].join(',');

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

  // Handle 204 No Content responses (no JSON body)
  if (response.status === 204) {
    if (!response.ok) {
      throw new Error('Request failed');
    }
    return { success: true };
  }

  // Guard against non-JSON responses (e.g., Django 500 HTML error page). Without
  // this, response.json() throws "Unexpected token '<'..." which hides the real
  // status code and confuses the user.
  let data;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  } else {
    const text = await response.text().catch(() => '');
    if (!response.ok) {
      const err = new Error(`Server error (${response.status}). Please try again.`);
      err.status = response.status;
      err.body = text;
      throw err;
    }
    return { success: true, raw: text };
  }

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

/**
 * Multipart upload with real progress + abort support (fetch has no upload progress API).
 * onProgress receives a value between 0 and 1.
 */
export function uploadWithProgress(endpoint, formData, { onProgress, signal } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}${endpoint}`);
    xhr.withCredentials = true;

    if (onProgress) {
      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable) onProgress(e.loaded / e.total);
      });
    }

    xhr.addEventListener('load', () => {
      let data = null;
      try { data = xhr.responseText ? JSON.parse(xhr.responseText) : null; } catch { /* non-JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(data);
      const err = new Error(data?.error || data?.message || `Upload failed (HTTP ${xhr.status})`);
      err.status = xhr.status;
      err.data = data;
      reject(err);
    });

    xhr.addEventListener('error', () => reject(new Error('Network error during upload.')));
    xhr.addEventListener('abort', () => {
      const e = new Error('Upload cancelled');
      e.name = 'AbortError';
      reject(e);
    });

    if (signal) {
      if (signal.aborted) { xhr.abort(); return; }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }

    xhr.send(formData);
  });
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

  registerAgencyTalent: async (username, email, password, passwordConfirm, inviteCode) => {
    const body = {
      email,
      password,
      password_confirm: passwordConfirm,
      invite_code: inviteCode,
    };
    
    // Only include username if provided (for agency talent it will be auto-generated)
    if (username) {
      body.username = username;
    }
    
    return apiRequest('/auth/register/agency-talent/', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  registerAgencyTalentViaInvite: async (inviteCode, username) => {
    return apiRequest('/auth/register/agency-talent-invite/', {
      method: 'POST',
      requireAuth: true,
      body: JSON.stringify({
        invite_code: inviteCode,
        username: username,
      }),
    });
  },

  getAgencyInviteLink: async () => {
    return apiRequest('/auth/agency/invite-link/');
  },

  generateAgencyInviteLink: async () => {
    return apiRequest('/auth/agency/invite-link/', {
      method: 'POST',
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

  // Google Sign-in — pass the ID token returned by @react-oauth/google.
  googleSignin: async (credential) => {
    return apiRequest('/auth/google/', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    });
  },

  verifyEmail: async (email, code) => {
    return apiRequest('/auth/verify-email/', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    });
  },

  resendVerification: async (email) => {
    return apiRequest('/auth/resend-verification/', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  passwordResetRequest: async (email) => {
    return apiRequest('/auth/password-reset/request/', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  passwordResetConfirm: async (email, code, newPassword, newPasswordConfirm) => {
    return apiRequest('/auth/password-reset/confirm/', {
      method: 'POST',
      body: JSON.stringify({
        email,
        code,
        new_password: newPassword,
        new_password_confirm: newPasswordConfirm,
      }),
    });
  },

  adminPasswordResetRequest: async (email) => {
    return apiRequest('/auth/admin/password-reset/request/', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  adminPasswordResetConfirm: async (email, code, newPassword, newPasswordConfirm) => {
    return apiRequest('/auth/admin/password-reset/confirm/', {
      method: 'POST',
      body: JSON.stringify({
        email,
        code,
        new_password: newPassword,
        new_password_confirm: newPasswordConfirm,
      }),
    });
  },

  changePassword: async (currentPassword, newPassword, newPasswordConfirm) => {
    return apiRequest('/auth/change-password/', {
      method: 'POST',
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
        new_password_confirm: newPasswordConfirm,
      }),
    });
  },

  // Signed-in password reset with an emailed 6-digit code (no current password)
  requestMyPasswordResetCode: () => apiRequest('/auth/me/password-reset/request/', { method: 'POST' }),

  confirmMyPasswordReset: (code, newPassword, newPasswordConfirm) =>
    apiRequest('/auth/me/password-reset/confirm/', {
      method: 'POST',
      body: JSON.stringify({ code, new_password: newPassword, new_password_confirm: newPasswordConfirm }),
    }),

  updateBio: async (bio) => {
    return apiRequest('/auth/me/bio/', {
      method: 'PATCH',
      body: JSON.stringify({ bio }),
    });
  },

  deleteAccount: async (username, password) => {
    return apiRequest('/auth/me/delete-account/', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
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

  updateNotificationPreferences: async (emailEnabled) => {
    return apiRequest('/auth/me/notification-preferences/', {
      method: 'PATCH',
      body: JSON.stringify({ email_notifications_enabled: emailEnabled }),
    });
  },

  // [TESTING] Admin role impersonation
  switchRole: async (accountType) => {
    return apiRequest('/auth/admin/switch-role/', {
      method: 'POST',
      body: JSON.stringify({ account_type: accountType }),
    });
  },
  endImpersonation: async () => {
    return apiRequest('/auth/admin/end-impersonation/', { method: 'POST' });
  },

  switchAccountType: async () => {
    return apiRequest('/auth/account/switch/', {
      method: 'POST'
    });
  },

  getProfileViews: async () => {
    return apiRequest('/auth/me/profile-views/');
  },

  updateProfile: async ({ username, name, email } = {}) => {
    const body = {};
    if (username !== undefined) body.username = username;
    if (name !== undefined) body.name = name;
    if (email !== undefined) body.email = email;
    return apiRequest('/auth/me/profile/', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  upgradeAccount: async (accountType, agencyTier = null) => {
    const body = { account_type: accountType };
    if (agencyTier) {
      body.agency_tier = agencyTier;
    }
    return apiRequest('/auth/account/upgrade/', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  linkAccount: async (usernameOrEmail, password) => {
    return apiRequest('/auth/link-account/', {
      method: 'POST',
      body: JSON.stringify({
        username_or_email: usernameOrEmail,
        password: password,
      }),
    });
  },

  uploadProfilePicture: async (file) => {
    const formData = new FormData();
    formData.append('profile_picture', file);
    return apiRequestMultipart('/auth/profile-picture/upload/', formData);
  },
};

// Payment API functions
export const paymentsAPI = {
  /**
   * Kick off a Stripe Checkout session for a subscription plan.
   *
   * When creating a NEW subscription from the plan picker, pass the desired
   * role + tier — the account_type flip happens on the backend AFTER Stripe
   * confirms payment, so callers never accidentally grant themselves a paid
   * role without paying.
   *
   * For an already-subscribed user creating an "update payment method"
   * session, both args can be omitted — the backend falls back to the
   * caller's current role.
   */
  createCheckoutSession: async (accountType = null, agencyTier = null, embedded = false) => {
    const body = { embedded };
    if (accountType) body.account_type = accountType;
    if (agencyTier) body.agency_tier = agencyTier;
    return apiRequest('/auth/payments/create-checkout-session/', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  // Applies a finished Embedded Checkout without waiting for the webhook.
  confirmCheckout: (sessionId) =>
    apiRequest('/auth/payments/confirm-checkout/', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId }),
    }),

  cancelSubscription: async () => {
    return apiRequest('/auth/payments/cancel-subscription/', {
      method: 'POST',
    });
  },

  getSubscriptionStatus: async () => {
    return apiRequest('/auth/payments/subscription-status/', {
      method: 'GET',
    });
  },
};

// Users API functions
export const usersAPI = {
  getUserProfile: async (username) => {
    return apiRequest(`/auth/profile/${username}/`);
  },

  getUserSubfolders: async (username) => {
    // For now, we'll extract from profile, but this should ideally be a separate endpoint
    const profile = await apiRequest(`/auth/profile/${username}/`);
    
    // Get all posts to find subfolders that have content
    const allVideos = profile.profile?.videos || [];
    const allPhotos = profile.profile?.photo_posts || [];
    const publicVideos = allVideos.filter(v => v.privacy === 'public');
    const publicPhotos = allPhotos.filter(p => p.privacy === 'public');
    
    // Extract all unique subfolders from posts (this will miss empty ones)
    const subfolderMap = new Map();
    
    // Process videos
    publicVideos.forEach(video => {
      if (video.subfolder && video.subfolder_name) {
        if (!subfolderMap.has(video.subfolder)) {
          subfolderMap.set(video.subfolder, {
            id: video.subfolder,
            name: video.subfolder_name,
            privacy_type: 'public',
            video_count: 0,
            photo_post_count: 0
          });
        }
        subfolderMap.get(video.subfolder).video_count++;
      }
    });
    
    // Process photos
    publicPhotos.forEach(photo => {
      if (photo.subfolder && photo.subfolder_name) {
        if (!subfolderMap.has(photo.subfolder)) {
          subfolderMap.set(photo.subfolder, {
            id: photo.subfolder,
            name: photo.subfolder_name,
            privacy_type: 'public',
            video_count: 0,
            photo_post_count: 0
          });
        }
        subfolderMap.get(photo.subfolder).photo_post_count++;
      }
    });
    
    return Array.from(subfolderMap.values());
  },

  getUserContent: async (username) => {
    const profile = await apiRequest(`/auth/profile/${username}/`);
    
    // Get all posts
    const allVideos = profile.profile?.videos || [];
    const allPhotos = profile.profile?.photo_posts || [];
    
    // Filter for public content
    const publicVideos = allVideos.filter(v => v.privacy === 'public');
    const publicPhotos = allPhotos.filter(p => p.privacy === 'public');
    
    // Use the public_subfolders data from backend
    const subfolders = profile.profile?.public_subfolders || [];
    
    // For the "Default" folder, we want videos/photos that are NOT in subfolders
    const defaultVideos = publicVideos.filter(v => !v.subfolder);
    const defaultPhotos = publicPhotos.filter(p => !p.subfolder);
    
    return {
      profile: profile.profile,
      content: {
        public: {
          videos: defaultVideos,
          photo_posts: defaultPhotos,
          subfolders: subfolders
        }
      }
    };
  },
};

// Privacy Settings API functions
export const privacyAPI = {
  getPrivacySettings: async () => {
    return apiRequest('/auth/privacy/');
  },

  updatePrivacySettings: async (privacySetting) => {
    return apiRequest('/auth/privacy/update/', {
      method: 'PATCH',
      body: JSON.stringify({ privacy_setting: privacySetting }),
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

  sendMessage: async (conversationId, content, attachmentType = 'none', attachmentUrl = null, replyTo = null) => {
    return apiRequest(`/auth/messages/conversations/${conversationId}/send/`, {
      method: 'POST',
      body: JSON.stringify({
        content: content,
        attachment_type: attachmentType,
        attachment_url: attachmentUrl,
        reply_to: replyTo,
      }),
    });
  },

  // Upload attachment (photo/video) for messages
  uploadAttachment: async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequestMultipart('/auth/messages/upload-attachment/', formData);
  },

  markMessageRead: async (messageId) => {
    return apiRequest(`/auth/messages/messages/${messageId}/read/`, {
      method: 'PATCH',
    });
  },

  // Mark every message in a conversation as read in one request (batch).
  markConversationRead: async (conversationId) => {
    return apiRequest(`/auth/messages/conversations/${conversationId}/mark-read/`, {
      method: 'POST',
    });
  },

  // Delta-fetch: pass sinceId to get only messages newer than that id.
  getConversationMessages: async (conversationId, sinceId = null) => {
    const q = sinceId != null ? `?since=${sinceId}` : '';
    return apiRequest(`/auth/messages/conversations/${conversationId}/messages/${q}`);
  },

  // Badge data for the Messages tab in the bottom nav.
  getUnreadSummary: async () => {
    return apiRequest('/auth/messages/unread-summary/');
  },

  // Delete one of the caller's own DM messages. Backend rejects non-senders.
  deleteMessage: async (messageId) =>
    apiRequest(`/auth/messages/messages/${messageId}/`, { method: 'DELETE' }),
};

// Videos API functions
export const videosAPI = {
  uploadVideo: async (file, folderId = null, description = '') => {
    const formData = new FormData();
    formData.append('video', file);
    if (folderId) {
      formData.append('folder_id', folderId);
    }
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

  // Move video to different privacy section or subfolder
  moveVideo: async (videoId, privacy, subfolderId = null) => {
    return apiRequest(`/auth/videos/${videoId}/move/`, {
      method: 'POST',
      body: JSON.stringify({ privacy, subfolder_id: subfolderId }),
    });
  },

  // Update video 
  updateVideo: async (videoId, { folderId, privacy }) => {
    const data = {};
    if (folderId !== undefined) data.folder_id = folderId;
    if (privacy !== undefined) data.privacy = privacy;
    return apiRequest(`/auth/videos/${videoId}/move/`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // Toggle video privacy
  togglePrivacy: async (videoId, privacy) => {
    return apiRequest(`/auth/videos/${videoId}/privacy/`, {
      method: 'POST',
      body: JSON.stringify({ privacy }),
    });
  },

  // Upload with real progress + abort. `opts.onProgress(0..1)` and `opts.signal`.
  uploadVideoWithProgress: async (file, folderId = null, description = '', opts = {}) => {
    const fd = new FormData();
    fd.append('video', file);
    if (folderId) fd.append('folder_id', folderId);
    if (description) fd.append('description', description);
    return uploadWithProgress('/auth/videos/upload/', fd, opts);
  },
};

// Content Organization API 
export const contentAPI = {
  getMyContent: async () => {
    return apiRequest('/auth/content/');
  },

  // Subfolder management
  createSubfolder: async (name, privacyType, description = '') => {
    return apiRequest('/auth/subfolders/create/', {
      method: 'POST',
      body: JSON.stringify({ name, privacy_type: privacyType, description }),
    });
  },

  getSubfolderDetail: async (subfolderId) => {
    return apiRequest(`/auth/subfolders/${subfolderId}/`);
  },

  updateSubfolder: async (subfolderId, updates) => {
    return apiRequest(`/auth/subfolders/${subfolderId}/update/`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  deleteSubfolder: async (subfolderId, deleteContents = false) => {
    return apiRequest(`/auth/subfolders/${subfolderId}/delete/`, {
      method: 'DELETE',
      body: JSON.stringify({ delete_contents: deleteContents }),
    });
  },

  // Move photo post to different privacy section or subfolder
  movePhotoPost: async (postId, privacy, subfolderId = null) => {
    return apiRequest(`/auth/photos/posts/${postId}/move/`, {
      method: 'POST',
      body: JSON.stringify({ privacy, subfolder_id: subfolderId }),
    });
  },

  // Subfolder access management (for private subfolders)
  grantSubfolderAccess: async (subfolderId, userId) => {
    return apiRequest('/auth/subfolders/access/grant/', {
      method: 'POST',
      body: JSON.stringify({ subfolder_id: subfolderId, user_id: userId }),
    });
  },

  getSubfolderAccessList: async (subfolderId) => {
    return apiRequest(`/auth/subfolders/${subfolderId}/access/`);
  },

  revokeSubfolderAccess: async (subfolderId, userId) => {
    return apiRequest(`/auth/subfolders/${subfolderId}/access/${userId}/`, {
      method: 'DELETE',
    });
  },

  requestSubfolderAccess: async (subfolderId, message = '') => {
    return apiRequest('/auth/subfolders/access/request/', {
      method: 'POST',
      body: JSON.stringify({ subfolder_id: subfolderId, message }),
    });
  },

  getMyAccessRequests: async () => {
    return apiRequest('/auth/subfolders/access/requests/');
  },

  respondToAccessRequest: async (requestId, action) => {
    return apiRequest(`/auth/subfolders/access/requests/${requestId}/respond/`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  },
};

// Private Folder Access API 
export const privateFolderAPI = {
  getInviteLink: async () => {
    return apiRequest('/auth/private-folder/invite-link/');
  },

  // Generate a new invite link
  generateInviteLink: async () => {
    return apiRequest('/auth/private-folder/invite-link/', {
      method: 'POST',
    });
  },

  requestAccess: async (inviteCode, message = '') => {
    return apiRequest('/auth/private-folder/request-access/', {
      method: 'POST',
      body: JSON.stringify({ invite_code: inviteCode, message }),
    });
  },

  getAccessRequests: async () => {
    return apiRequest('/auth/private-folder/access-requests/');
  },

  respondToRequest: async (requestId, action) => {
    return apiRequest(`/auth/private-folder/access-requests/${requestId}/respond/`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  },

  // Get list of users who have access
  getAccessList: async () => {
    return apiRequest('/auth/private-folder/access-list/');
  },

  // Revoke a user's access
  revokeAccess: async (userId) => {
    return apiRequest(`/auth/private-folder/revoke/${userId}/`, {
      method: 'DELETE',
    });
  },

  // Check if current user has access to someone's private folder
  checkAccess: async (username) => {
    return apiRequest(`/auth/private-folder/check-access/${username}/`);
  },
};

// Profile Access API (for private profiles)
export const profileAccessAPI = {
  // Request access to view a private profile
  requestAccess: async (username, message = '') => {
    return apiRequest('/auth/profile-access/request/', {
      method: 'POST',
      body: JSON.stringify({ username, message }),
    });
  },

  // Get pending access requests for your profile
  getAccessRequests: async () => {
    return apiRequest('/auth/profile-access/requests/');
  },

  // Approve or deny an access request
  respondToRequest: async (requestId, action) => {
    return apiRequest(`/auth/profile-access/requests/${requestId}/respond/`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  },

  // Get list of users who have access to your profile
  getAccessList: async () => {
    return apiRequest('/auth/profile-access/list/');
  },

  // Revoke a user's access to your profile
  revokeAccess: async (userId) => {
    return apiRequest(`/auth/profile-access/revoke/${userId}/`, {
      method: 'DELETE',
    });
  },

  // Check if current user has access to view a profile
  checkAccess: async (username) => {
    return apiRequest(`/auth/profile-access/check/${username}/`);
  },
};

// Photos API functions
export const photosAPI = {
  // The caller's own photo posts (public folders), including ones awaiting approval.
  getMyPhotoPosts: () => apiRequest('/auth/photos/my/'),

  // Upload multiple images (up to 5)
  uploadPhotos: async (files, folderId = null, description = '') => {
    const formData = new FormData();
    files.slice(0, 5).forEach((file) => formData.append('images', file));
    if (folderId) {
      formData.append('folder_id', folderId);
    }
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

  // Toggle photo post privacy
  togglePrivacy: async (postId, privacy) => {
    return apiRequest(`/auth/photos/posts/${postId}/privacy/`, {
      method: 'POST',
      body: JSON.stringify({ privacy }),
    });
  },

  // Upload with real progress + abort. `opts.onProgress(0..1)` and `opts.signal`.
  uploadPhotosWithProgress: async (files, folderId = null, description = '', opts = {}) => {
    const fd = new FormData();
    files.slice(0, MAX_PHOTOS_PER_POST).forEach((f) => fd.append('images', f));
    if (folderId) fd.append('folder_id', folderId);
    if (description) fd.append('description', description);
    return uploadWithProgress('/auth/photos/upload/', fd, opts);
  },

  // Talent-tier mixed-media upload: photos + videos + GIFs together, up to 30.
  // `newFolder` (optional): { name, privacy } — creates the folder server-side.
  uploadMediaWithProgress: async (files, { folderId = null, newFolder = null, description = '' } = {}, opts = {}) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('media', f));
    if (folderId) fd.append('folder_id', folderId);
    if (newFolder?.name) {
      fd.append('create_folder_name', newFolder.name);
      if (newFolder.privacy) fd.append('create_folder_privacy', newFolder.privacy);
    }
    if (description) fd.append('description', description);
    return uploadWithProgress('/auth/photos/upload/', fd, opts);
  },
};

// Unified Posts API
export const postsAPI = {
  getFeed: async () => {
    const data = await apiRequest('/auth/posts/feed/');
    return data;
  },

  // One post for a shareable post link. postType: 'video' | 'photo'
  getPost: async (postType, postId) => {
    return apiRequest(`/auth/posts/${postType}/${postId}/`);
  },
};

// View analytics (post and folder views). Fire-and-forget: each item is sent
// at most once per day per page session — matching the backend's per-day
// dedupe — and failures are ignored so tracking can never break the UI.
const reportedViews = new Set();
const reportView = (key, endpoint) => {
  const dailyKey = `${new Date().toDateString()}|${key}`;
  if (reportedViews.has(dailyKey)) return;
  reportedViews.add(dailyKey);
  apiRequest(endpoint, { method: 'POST' }).catch(() => {});
};

export const viewsAPI = {
  // postType: 'video' | 'photo'
  recordPostView: (postType, postId) =>
    reportView(`post:${postType}:${postId}`, `/auth/posts/${postType}/${postId}/view/`),
  recordFolderView: (folderId) =>
    reportView(`folder:${folderId}`, `/auth/subfolders/${folderId}/view/`),
};

// Post Reports API functions
export const postReportsAPI = {
  submitReport: async (postId, postType, reason, note = null) => {
    const body = { reason, note };
    if (postType === 'video') {
      body.video_id = postId;
    } else if (postType === 'photo') {
      body.photo_post_id = postId;
    }
    return apiRequest('/auth/post-reports/', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  // Get all post reports (admin only)
  getAdminReports: async (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.reporter_type) params.append('reporter_type', filters.reporter_type);
    const query = params.toString() ? `?${params.toString()}` : '';
    return apiRequest(`/auth/post-reports/admin/${query}`);
  },

  // Update post report status (admin only)
  updateReportStatus: async (reportId, status) => {
    return apiRequest(`/auth/post-reports/${reportId}/status/`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
};

// Message Reports API functions
export const messageReportsAPI = {
  // Submit a message report (DM). Backend note field is a CharField that
  // rejects null — coerce nullish/whitespace-only notes to an empty string.
  submitReport: async (messageId, reason, note = null) => {
    return apiRequest('/auth/message-reports/', {
      method: 'POST',
      body: JSON.stringify({
        message_id: messageId,
        reason,
        note: (note || '').toString(),
      }),
    });
  },

  // Submit a group message report
  submitGroupReport: async (groupMessageId, reason, note = null) => {
    return apiRequest('/auth/message-reports/', {
      method: 'POST',
      body: JSON.stringify({
        group_message_id: groupMessageId,
        reason,
        note: (note || '').toString(),
      }),
    });
  },

  // Get all message reports (admin only)
  getAdminReports: async (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.reporter_type) params.append('reporter_type', filters.reporter_type);
    const query = params.toString() ? `?${params.toString()}` : '';
    return apiRequest(`/auth/message-reports/admin/${query}`);
  },

  // The reported message with the messages around it (admin only)
  getAdminReportContext: (reportId) => apiRequest(`/auth/message-reports/admin/${reportId}/context/`),

  // Update message report status (admin only)
  updateReportStatus: async (reportId, status) => {
    return apiRequest(`/auth/message-reports/${reportId}/status/`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
};

// Favorites API functions (Videos + Photo posts)
export const favoritesAPI = {
  // Toggle favorite (add or remove). `postType` is 'video' or 'photo'; falls
  // back to 'video' so existing call sites keep working unchanged.
  toggleFavorite: async (postId, postType = 'video') => {
    const body = postType === 'photo' ? { photo_post_id: postId } : { video_id: postId };
    return apiRequest('/auth/favorites/toggle/', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  // Get user's favorites
  getMyFavorites: async () => {
    return apiRequest('/auth/favorites/my/');
  },

  // Check if a post (video or photo) is favorited. `postType` matches toggle().
  checkFavorite: async (postId, postType = 'video') => {
    const q = postType === 'photo' ? '?type=photo' : '';
    return apiRequest(`/auth/favorites/check/${postId}/${q}`);
  },
};

// Email-based agency-talent invites + agency post moderation
export const agencyInvitesAPI = {
  listInvites: () => apiRequest('/auth/agency/invites/'),
  createInvite: (email, message = '') =>
    apiRequest('/auth/agency/invites/', {
      method: 'POST',
      body: JSON.stringify({ email, message }),
    }),
  cancelInvite: (id) =>
    apiRequest(`/auth/agency/invites/${id}/`, { method: 'DELETE' }),
  // Public verify — used by the invite acceptance page before login/signup.
  verifyToken: (token) =>
    apiRequest(`/auth/agency-invites/verify/?token=${encodeURIComponent(token)}`),
  acceptToken: (token) =>
    apiRequest('/auth/agency-invites/accept/', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  // Public one-step accept — works for both brand-new invitees (needs
  // username + password) and existing accounts (needs their password).
  // Returns the newly-logged-in user on success.
  complete: ({ token, password, username }) =>
    apiRequest('/auth/agency-invites/complete/', {
      method: 'POST',
      body: JSON.stringify({
        token,
        password,
        ...(username ? { username } : {}),
      }),
    }),
  // Agency moderation
  deleteTalentVideo: (videoId) =>
    apiRequest(`/auth/agency/talents/videos/${videoId}/`, { method: 'DELETE' }),
  deleteTalentPhotoPost: (postId) =>
    apiRequest(`/auth/agency/talents/photo-posts/${postId}/`, { method: 'DELETE' }),
};

// Instagram-style Saved posts + Collections API
export const savedAPI = {
  listCollections: () => apiRequest('/auth/saved/collections/'),
  createCollection: (name) =>
    apiRequest('/auth/saved/collections/create/', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  renameCollection: (id, name) =>
    apiRequest(`/auth/saved/collections/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  deleteCollection: (id) =>
    apiRequest(`/auth/saved/collections/${id}/`, { method: 'DELETE' }),
  getCollectionPosts: (id) => apiRequest(`/auth/saved/collections/${id}/posts/`),
  // Save a post. `postType` is 'video' or 'photo'. `collectionIds` optional —
  // when omitted the post goes to the caller's default "All Saved" collection.
  savePost: (postType, postId, collectionIds = null) =>
    apiRequest('/auth/saved/posts/save/', {
      method: 'POST',
      body: JSON.stringify({
        post_type: postType,
        post_id: postId,
        ...(collectionIds ? { collection_ids: collectionIds } : {}),
      }),
    }),
  unsavePost: (postType, postId) =>
    apiRequest('/auth/saved/posts/unsave/', {
      method: 'POST',
      body: JSON.stringify({ post_type: postType, post_id: postId }),
    }),
  setCollectionsForPost: (postType, postId, collectionIds) =>
    apiRequest('/auth/saved/posts/set-collections/', {
      method: 'POST',
      body: JSON.stringify({
        post_type: postType,
        post_id: postId,
        collection_ids: collectionIds,
      }),
    }),
  checkSaved: (postType, postId) =>
    apiRequest(`/auth/saved/posts/check/?post_type=${encodeURIComponent(postType)}&post_id=${encodeURIComponent(postId)}`),
};

// Talent Favorites API functions
export const talentFavoritesAPI = {
  // Toggle talent favorite (add or remove)
  toggleFavorite: async (talentId) => {
    return apiRequest('/auth/favorites/talents/toggle/', {
      method: 'POST',
      body: JSON.stringify({ talent_id: talentId }),
    });
  },

  // Get user's favorite talents
  getMyFavorites: async () => {
    return apiRequest('/auth/favorites/talents/my/');
  },

  // Check if talent is favorited
  checkFavorite: async (talentId) => {
    return apiRequest(`/auth/favorites/talents/check/${talentId}/`);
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

  // Send message to group (with optional attachment)
  sendGroupMessage: async (groupId, content, attachmentType = 'none', attachmentUrl = null, replyTo = null) => {
    return apiRequest(`/auth/groups/${groupId}/send/`, {
      method: 'POST',
      body: JSON.stringify({
        content,
        attachment_type: attachmentType,
        attachment_url: attachmentUrl,
        reply_to: replyTo,
      }),
    });
  },

  // Delete one of the caller's own group messages. Only the sender.
  deleteGroupMessage: async (groupId, messageId) =>
    apiRequest(`/auth/groups/${groupId}/messages/${messageId}/`, { method: 'DELETE' }),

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

// Admin Analytics API functions
export const adminAnalyticsAPI = {
  getStats: async () => {
    return apiRequest('/auth/admin/analytics/stats/');
  },

  getUsers: async () => {
    return apiRequest('/auth/admin/analytics/users/');
  },

  getTalents: async () => {
    return apiRequest('/auth/admin/analytics/talents/');
  },

  getAgencies: async () => {
    return apiRequest('/auth/admin/analytics/agencies/');
  },

  getSuspendedAccounts: async (type = null) => {
    const query = type ? `?type=${type}` : '';
    return apiRequest(`/auth/admin/analytics/suspended/${query}`);
  },

  getSuspendedPosts: async (type = null) => {
    const query = type ? `?type=${type}` : '';
    return apiRequest(`/auth/admin/analytics/suspended-posts/${query}`);
  },

  getNotifications: async () => {
    return apiRequest('/auth/admin/analytics/notifications/');
  },
};

// User Notifications API functions
export const notificationsAPI = {
  getNotifications: async (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.type) params.append('type', filters.type);
    if (filters.category) params.append('category', filters.category);
    if (filters.is_read !== undefined) params.append('is_read', filters.is_read);
    const query = params.toString() ? `?${params.toString()}` : '';
    return apiRequest(`/auth/notifications/${query}`);
  },

  getNotification: async (notificationId) => {
    return apiRequest(`/auth/notifications/${notificationId}/`);
  },

  markAsRead: async (notificationId) => {
    return apiRequest(`/auth/notifications/${notificationId}/read/`, {
      method: 'PATCH',
    });
  },

  markAllAsRead: async () => {
    return apiRequest('/auth/notifications/read-all/', {
      method: 'POST',
    });
  },

  deleteNotification: async (notificationId) => {
    return apiRequest(`/auth/notifications/${notificationId}/delete/`, {
      method: 'DELETE',
    });
  },

  clearAll: async () => {
    return apiRequest('/auth/notifications/clear-all/', {
      method: 'DELETE',
    });
  },
};

// Admin Post Suspension API
export const adminPostsAPI = {
  suspendPost: async (postType, postId, reason) => {
    return apiRequest('/auth/admin/posts/suspend/', {
      method: 'POST',
      body: JSON.stringify({
        post_type: postType,
        post_id: postId,
        reason,
      }),
    });
  },

  unsuspendPost: async (postType, postId) => {
    return apiRequest('/auth/admin/posts/unsuspend/', {
      method: 'POST',
      body: JSON.stringify({
        post_type: postType,
        post_id: postId,
      }),
    });
  },

  changePassword: async (currentPassword, newPassword, confirmPassword) => {
    return apiRequest('/auth/admin/change-password/', {
      method: 'POST',
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      }),
    });
  },

  suspendAccount: async (userId, reason) => {
    return apiRequest('/auth/admin/accounts/suspend/', {
      method: 'POST',
      body: JSON.stringify({
        user_id: userId,
        reason,
      }),
    });
  },

  unsuspendAccount: async (userId) => {
    return apiRequest('/auth/admin/accounts/unsuspend/', {
      method: 'POST',
      body: JSON.stringify({
        user_id: userId,
      }),
    });
  },
};

// Super Admin API
export const superAdminAPI = {
  listAdmins: () => apiRequest('/auth/superadmin/admins/'),

  createAdmin: (username, email, password) =>
    apiRequest('/auth/superadmin/admins/create/', {
      method: 'POST',
      body: JSON.stringify({ username, email, password }),
    }),

  deleteAdmin: (userId) =>
    apiRequest(`/auth/superadmin/admins/${userId}/delete/`, { method: 'POST' }),

  promoteUser: (username) =>
    apiRequest('/auth/superadmin/users/promote/', {
      method: 'POST',
      body: JSON.stringify({ username }),
    }),

  resetAdminPassword: (userId, newPassword) =>
    apiRequest(`/auth/superadmin/admins/${userId}/reset-password/`, {
      method: 'POST',
      body: JSON.stringify({ new_password: newPassword }),
    }),
};

// Settings API for invite codes and other settings
export const settingsAPI = {
  generateInviteCode: async () => {
    return apiRequest('/auth/agency/invite-link/', {
      method: 'POST',
      requireAuth: true,
    });
  },

  getInviteCode: async () => {
    return apiRequest('/auth/agency/invite-link/', {
      method: 'GET',
      requireAuth: true,
    });
  },
};

// --- Folder Management API ---
export const foldersAPI = {
  // Get all folders for current user
  getFolders: async () => {
    return apiRequest('/auth/folders/');
  },

  // Create a new folder or subfolder
  createFolder: async (name, parentId = null, privacy = 'public') => {
    const data = { name, privacy };
    if (parentId) {
      data.parent_id = parentId;
    }
    return apiRequest('/auth/folders/create/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // Update folder name
  updateFolder: async (folderId, name) => {
    return apiRequest(`/auth/folders/${folderId}/update/`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
  },

  // Update folder privacy
  updateFolderPrivacy: async (folderId, privacy) => {
    return apiRequest(`/auth/folders/${folderId}/privacy/`, {
      method: 'PATCH',
      body: JSON.stringify({ privacy }),
    });
  },

  // Update subfolder privacy
  updateSubfolderPrivacy: async (subfolderId, privacy) => {
    return apiRequest(`/auth/subfolders/${subfolderId}/privacy/`, {
      method: 'PATCH',
      body: JSON.stringify({ privacy }),
    });
  },

  // Delete a folder
  deleteFolder: async (folderId) => {
    const response = await fetch(`${API_BASE_URL}/auth/folders/${folderId}/delete/`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!response.ok) {
      let msg = 'Failed to delete folder';
      try {
        const data = await response.json();
        msg = data?.error || data?.message || msg;
      } catch { void 0; }
      throw new Error(msg);
    }
    return true;
  },
};

// Search API functions
export const searchAPI = {
  searchAccounts: async (query, limit = 20) => {
    const params = new URLSearchParams();
    params.append('q', query);
    params.append('limit', limit.toString());
    return apiRequest(`/auth/search/accounts/?${params.toString()}`);
  },

  searchPosts: async (query, type = 'all', limit = 20) => {
    const params = new URLSearchParams();
    params.append('q', query);
    params.append('type', type);
    params.append('limit', limit.toString());
    return apiRequest(`/auth/search/posts/?${params.toString()}`);
  },
};

// Agency Talent Management API
export const agencyAPI = {
  getAgencyTalents: async () => {
    return apiRequest('/auth/agency/talents/');
  },

  // Talents' posts waiting for this agency's approval.
  getPendingPosts: () => apiRequest('/auth/agency/pending-posts/'),

  // decision: 'approve' | 'decline'. postType: 'video' | 'photo'
  reviewPost: (postType, postId, decision) =>
    apiRequest(`/auth/agency/posts/${postType}/${postId}/review/`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    }),

  getTalentContent: async (talentId) => {
    return apiRequest(`/auth/agency/talents/${talentId}/content/`);
  },

  updateTalentPrivacy: async (talentId, privacySetting) => {
    return apiRequest(`/auth/agency/talents/${talentId}/privacy/`, {
      method: 'POST',
      body: JSON.stringify({ privacy_setting: privacySetting }),
    });
  },

  updateTalentSubfolderPrivacy: async (talentId, subfolderId, privacyType) => {
    return apiRequest(`/auth/agency/talents/${talentId}/subfolders/${subfolderId}/privacy/`, {
      method: 'POST',
      body: JSON.stringify({ privacy_type: privacyType }),
    });
  },
};
