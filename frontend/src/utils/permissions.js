/**
 * Central rule for "can this user post?".
 *
 * Kept in one place so the bottom nav, the /post route guard, and any future
 * "New post" affordance all agree with the backend (PhotoUploadView /
 * VideoUploadView allow the same set). Any change here should mirror the
 * backend's allowlist.
 *
 * Allowed roles: talent, agency_talent, agency.
 * Blocked roles:  user, admin, superadmin.
 */
export const POSTING_ROLES = ['talent', 'agency_talent', 'agency'];

export function canPost(user) {
    return !!user && POSTING_ROLES.includes(user.account_type);
}
