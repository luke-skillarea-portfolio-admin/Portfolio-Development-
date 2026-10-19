import { useState, useEffect, useCallback } from 'react';
import { FiTrash2, FiKey, FiUserPlus, FiShield, FiChevronLeft } from 'react-icons/fi';
import { superAdminAPI } from '../../services/api';
import { summarizeAdmins } from '../../utils/admins';

export default function SuperAdminPanel({ onBack }) {
    const [tab, setTab] = useState('list'); // 'list' | 'create' | 'promote'
    const [admins, setAdmins] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    // Reset password inline state
    const [resetTarget, setResetTarget] = useState(null);
    const [resetPassword, setResetPassword] = useState('');
    const [resetBusy, setResetBusy] = useState(false);

    // Create admin form
    const [createForm, setCreateForm] = useState({ username: '', email: '', password: '' });
    const [createBusy, setCreateBusy] = useState(false);

    // Promote form
    const [promoteUsername, setPromoteUsername] = useState('');
    const [promoteBusy, setPromoteBusy] = useState(false);

    const fetchAdmins = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const res = await superAdminAPI.listAdmins();
            setAdmins(res.admins || []);
        } catch {
            setError('Failed to load admin list.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (tab === 'list') fetchAdmins();
    }, [tab, fetchAdmins]);

    const flash = (msg, isError = false) => {
        if (isError) setError(msg);
        else setSuccess(msg);
        setTimeout(() => { setError(''); setSuccess(''); }, 4000);
    };

    const handleDelete = async (admin) => {
        if (!window.confirm(`Deactivate "${admin.username}"? They will no longer be able to log in.`)) return;
        try {
            await superAdminAPI.deleteAdmin(admin.id);
            flash(`"${admin.username}" has been deactivated.`);
            fetchAdmins();
        } catch (e) {
            flash(e?.message || 'Failed to deactivate admin.', true);
        }
    };

    const handleResetPassword = async (adminId) => {
        if (!resetPassword || resetPassword.length < 8) {
            flash('Password must be at least 8 characters.', true);
            return;
        }
        setResetBusy(true);
        try {
            await superAdminAPI.resetAdminPassword(adminId, resetPassword);
            flash('Password reset successfully.');
            setResetTarget(null);
            setResetPassword('');
        } catch (e) {
            flash(e?.message || 'Failed to reset password.', true);
        } finally {
            setResetBusy(false);
        }
    };

    const handleCreate = async (e) => {
        e.preventDefault();
        setCreateBusy(true);
        setError('');
        try {
            await superAdminAPI.createAdmin(createForm.username, createForm.email, createForm.password);
            flash(`Admin "${createForm.username}" created successfully.`);
            setCreateForm({ username: '', email: '', password: '' });
            setTab('list');
        } catch (err) {
            flash(err?.message || 'Failed to create admin.', true);
        } finally {
            setCreateBusy(false);
        }
    };

    const handlePromote = async (e) => {
        e.preventDefault();
        setPromoteBusy(true);
        setError('');
        try {
            await superAdminAPI.promoteUser(promoteUsername.trim());
            flash(`"${promoteUsername}" promoted to admin.`);
            setPromoteUsername('');
            fetchAdmins();
        } catch (err) {
            flash(err?.message || 'Failed to promote user.', true);
        } finally {
            setPromoteBusy(false);
        }
    };

    const counts = summarizeAdmins(admins);
    const summary = [
        { label: 'Total admins', value: counts.total },
        { label: 'Active', value: counts.active },
        { label: 'Deactivated', value: counts.deactivated },
        { label: 'Super admins', value: counts.superAdmins },
    ];

    return (
        <div className="super-admin-panel">
            <div className="sap-header">
                <button className="sap-back" onClick={onBack}>
                    <FiChevronLeft size={18} /> Back
                </button>
                <h2 className="sap-title"><FiShield size={18} /> Admin Management</h2>
            </div>

            {error && <div className="sap-banner sap-banner--err">{error}</div>}
            {success && <div className="sap-banner sap-banner--ok">{success}</div>}

            <div className="sap-summary" aria-live="polite">
                {summary.map(({ label, value }) => (
                    <div key={label} className="sap-summary__card">
                        <span className="sap-summary__value">{loading && admins.length === 0 ? '–' : value}</span>
                        <span className="sap-summary__label">{label}</span>
                    </div>
                ))}
            </div>

            <div className="sap-tabs">
                <button className={`sap-tab${tab === 'list' ? ' active' : ''}`} onClick={() => setTab('list')}>
                    All Admins
                </button>
                <button className={`sap-tab${tab === 'create' ? ' active' : ''}`} onClick={() => setTab('create')}>
                    <FiUserPlus size={14} /> Create Admin
                </button>
                <button className={`sap-tab${tab === 'promote' ? ' active' : ''}`} onClick={() => setTab('promote')}>
                    Promote User
                </button>
            </div>

            {/* ── List tab ── */}
            {tab === 'list' && (
                <div className="sap-list-wrap">
                    {loading ? (
                        <div className="sap-loading">Loading…</div>
                    ) : admins.length === 0 ? (
                        <div className="sap-empty">No admin accounts found.</div>
                    ) : (
                        <table className="sap-table">
                            <thead>
                                <tr>
                                    <th>Username</th>
                                    <th>Email</th>
                                    <th>Role</th>
                                    <th>Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {admins.map((a) => (
                                    <>
                                        <tr key={a.id}>
                                            <td>{a.username}</td>
                                            <td>{a.email}</td>
                                            <td>
                                                <span className={`sap-badge sap-badge--${a.account_type}`}>
                                                    {a.account_type}
                                                </span>
                                            </td>
                                            <td>
                                                <span className={`sap-badge ${a.is_active ? 'sap-badge--active' : 'sap-badge--inactive'}`}>
                                                    {a.is_active ? 'Active' : 'Inactive'}
                                                </span>
                                            </td>
                                            <td className="sap-actions">
                                                {a.account_type !== 'superadmin' && (
                                                    <>
                                                        <button
                                                            className="sap-btn sap-btn--icon sap-btn--key"
                                                            title="Reset password"
                                                            onClick={() => {
                                                                setResetTarget(resetTarget === a.id ? null : a.id);
                                                                setResetPassword('');
                                                            }}
                                                        >
                                                            <FiKey size={15} />
                                                        </button>
                                                        <button
                                                            className="sap-btn sap-btn--icon sap-btn--danger"
                                                            title="Deactivate admin"
                                                            onClick={() => handleDelete(a)}
                                                        >
                                                            <FiTrash2 size={15} />
                                                        </button>
                                                    </>
                                                )}
                                            </td>
                                        </tr>
                                        {resetTarget === a.id && (
                                            <tr key={`reset-${a.id}`} className="sap-reset-row">
                                                <td colSpan={5}>
                                                    <div className="sap-reset-inline">
                                                        <span className="sap-reset-label">New password for <strong>{a.username}</strong>:</span>
                                                        <input
                                                            type="password"
                                                            className="sap-input"
                                                            placeholder="Min 8 characters"
                                                            value={resetPassword}
                                                            onChange={(e) => setResetPassword(e.target.value)}
                                                        />
                                                        <button
                                                            className="sap-btn sap-btn--primary"
                                                            disabled={resetBusy}
                                                            onClick={() => handleResetPassword(a.id)}
                                                        >
                                                            {resetBusy ? 'Saving…' : 'Save'}
                                                        </button>
                                                        <button
                                                            className="sap-btn sap-btn--ghost"
                                                            onClick={() => { setResetTarget(null); setResetPassword(''); }}
                                                        >
                                                            Cancel
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            )}

            {/* ── Create tab ── */}
            {tab === 'create' && (
                <form className="sap-form" onSubmit={handleCreate}>
                    <label className="sap-label">Username</label>
                    <input
                        className="sap-input"
                        value={createForm.username}
                        onChange={(e) => setCreateForm(f => ({ ...f, username: e.target.value }))}
                        required
                        placeholder="admin_username"
                    />
                    <label className="sap-label">Email</label>
                    <input
                        className="sap-input"
                        type="email"
                        value={createForm.email}
                        onChange={(e) => setCreateForm(f => ({ ...f, email: e.target.value }))}
                        required
                        placeholder="admin@example.com"
                    />
                    <label className="sap-label">Password</label>
                    <input
                        className="sap-input"
                        type="password"
                        value={createForm.password}
                        onChange={(e) => setCreateForm(f => ({ ...f, password: e.target.value }))}
                        required
                        placeholder="Min 8 characters"
                        minLength={8}
                    />
                    <p className="sap-hint">The admin can log in immediately — no email verification required.</p>
                    <button className="sap-btn sap-btn--primary sap-btn--full" type="submit" disabled={createBusy}>
                        {createBusy ? 'Creating…' : 'Create Admin'}
                    </button>
                </form>
            )}

            {/* ── Promote tab ── */}
            {tab === 'promote' && (
                <form className="sap-form" onSubmit={handlePromote}>
                    <label className="sap-label">Username to promote</label>
                    <input
                        className="sap-input"
                        value={promoteUsername}
                        onChange={(e) => setPromoteUsername(e.target.value)}
                        required
                        placeholder="exact_username"
                    />
                    <p className="sap-hint">
                        The user's account type will be changed to <strong>admin</strong>. They can then log in via the Admin Login page.
                    </p>
                    <button className="sap-btn sap-btn--primary sap-btn--full" type="submit" disabled={promoteBusy}>
                        {promoteBusy ? 'Promoting…' : 'Promote to Admin'}
                    </button>
                </form>
            )}
        </div>
    );
}
