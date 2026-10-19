/**
 * Head-counts for the super admin's Admin Management view, from the list
 * returned by superAdminAPI.listAdmins() (admin + superadmin accounts;
 * deactivated admins stay in the list with is_active = false).
 */
export function summarizeAdmins(admins = []) {
    const active = admins.filter((a) => a.is_active).length;
    return {
        total: admins.length,
        active,
        deactivated: admins.length - active,
        superAdmins: admins.filter((a) => a.account_type === 'superadmin').length,
    };
}
