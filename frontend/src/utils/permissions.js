/**
 * Central rules for posting and the Post button.
 *
 * POSTING_ROLES mirrors the backend allowlist (POSTING_ROLES in
 * backend/accounts/views.py, used by the video/photo upload views) —
 * change both together.
 *
 *   talent, agency_talent, agency → can post
 *   user (and logged out)  → see the Post button; it leads to login / the
 *                            Talent subscription instead
 *   admin, superadmin      → no Post button
 */
export const POSTING_ROLES = ['talent', 'agency_talent', 'agency'];

const NO_POST_BUTTON_ROLES = ['admin', 'superadmin'];

// Admins moderate content but never own folders (mirrors NO_FOLDER_ROLES in
// backend/accounts/views.py).
const NO_FOLDER_ROLES = ['admin', 'superadmin'];

// Roles with view analytics on their profile (mirrors backend _VIEW_TRACKED_ROLES).
const VIEW_ANALYTICS_ROLES = ['talent', 'agency', 'agency_talent'];

export function canPost(user) {
    return !!user && POSTING_ROLES.includes(user.account_type);
}

export function showsPostButton(user) {
    return !user || !NO_POST_BUTTON_ROLES.includes(user.account_type);
}

export function canCreateFolders(user) {
    return !!user && !NO_FOLDER_ROLES.includes(user.account_type);
}

export function hasViewAnalytics(user) {
    return !!user && VIEW_ANALYTICS_ROLES.includes(user.account_type);
}
