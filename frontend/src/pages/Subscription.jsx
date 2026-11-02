import { useEffect, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";
import { FiCheck } from "react-icons/fi";
import { SettingsLayout } from "../components/layout/SettingsLayout";
import { loadStripe } from "@stripe/stripe-js";
import EmbeddedCheckoutModal from "../components/EmbeddedCheckoutModal";
import NoticeDialog from "../components/NoticeDialog";
import { paymentsAPI } from "../services/api";

// The mobile app keeps the hosted Stripe page; the website embeds checkout.
const isNativeApp = () => !!window.Capacitor?.isNativePlatform?.();

// postingHint: opened from the Post button by a basic user — explain that
// posting needs the Talent plan and highlight it.
export default function Subscription({ onNavigateToMainProfile, onNavigate, postingHint = false }) {
    const { user, checkAuth } = useAuth();
    const [checkout, setCheckout] = useState(null); // Stripe Embedded Checkout instance while open
    const [notice, setNotice] = useState(null);
    const [loadingPlan, setLoadingPlan] = useState(null); // 'talent' | 'agency-tier1' | 'agency-tier2'
    const [paymentLoading, setPaymentLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    // Define subscription plans
    const SUBSCRIPTIONS = {
        talent: {
            name: "Talent Subscription",
            price: "$10.99 CAD",
            pricePerMonth: 10.99,
        },
        agency_tier1: {
            name: "Agency Subscription - Tier 1",
            price: "$39.99 CAD",
            pricePerMonth: 39.99,
        },
        agency_tier2: {
            name: "Agency Subscription - Tier 2",
            price: "$69.99 CAD",
            pricePerMonth: 69.99,
        }
    };

    // Clicking a plan tile no longer flips the account_type up front. Instead
    // we open Stripe Checkout with the desired role in metadata, and the
    // backend promotes the account only after payment succeeds. If the user
    // closes checkout, nothing changes — they stay on their current role.
    // Stripe allows one instance at a time. This runs after the popup's own
    // cleanup has unmounted it: on close, on completion, or on leaving the page.
    useEffect(() => () => checkout?.destroy(), [checkout]);

    const openEmbeddedCheckout = async ({ publishable_key, client_secret, session_id }) => {
        const stripe = await loadStripe(publishable_key);
        const instance = await stripe.initEmbeddedCheckout({
            clientSecret: client_secret,
            onComplete: async () => {
                let confirmed = true;
                try {
                    await paymentsAPI.confirmCheckout(session_id);
                } catch {
                    confirmed = false; // Paid on Stripe — the webhook will still activate it.
                }
                await checkAuth();
                setCheckout(null);
                setNotice(confirmed
                    ? { title: 'Payment successful!', message: 'Your subscription is now active. Welcome!' }
                    : { title: 'Payment received', message: 'Your payment is confirmed. It may take a minute for your subscription to update.' });
            },
        });
        setCheckout(instance);
    };

    const handleUpgrade = async (accountType, agencyTier = null) => {
        if (loadingPlan) return;
        const planKey = accountType === 'agency' ? `agency-${agencyTier}` : accountType;
        setError('');
        setSuccess('');
        setLoadingPlan(planKey);
        try {
            if (isNativeApp()) {
                const response = await paymentsAPI.createCheckoutSession(accountType, agencyTier);
                window.location.href = response.checkout_url;
                return; // leaving the app's page — keep the button in its loading state
            }
            await openEmbeddedCheckout(await paymentsAPI.createCheckoutSession(accountType, agencyTier, true));
            setLoadingPlan(null);
        } catch (err) {
            setError(err?.message || 'Failed to start checkout. Please try again.');
            setLoadingPlan(null);
        }
    };

    const handleCancelSubscription = async () => {
        if (!window.confirm('Are you sure you want to cancel your subscription? It will remain active until the end of the current billing period.')) {
            return;
        }

        setError('');
        setPaymentLoading(true);

        try {
            await paymentsAPI.cancelSubscription();
            setSuccess('Subscription will be canceled at the end of the current billing period.');
        } catch (err) {
            setError(err?.message || 'Failed to cancel subscription');
        } finally {
            setPaymentLoading(false);
        }
    };

    const getCurrentSubscription = () => {
        if (user?.account_type === 'talent' || user?.account_type === 'agency_talent') {
            return SUBSCRIPTIONS.talent;
        } else if (user?.account_type === 'agency') {
            const tier = user?.agency_tier || 'tier1';
            return SUBSCRIPTIONS[`agency_${tier}`];
        }
        return null;
    };

    const getStatusColor = (status) => {
        switch (status) {
            case 'active':
                return '#6bff6b';
            case 'past_due':
                return '#ffa500';
            case 'canceled':
            case 'unpaid':
                return '#ff6b6b';
            default:
                return '#999';
        }
    };

    const getStatusDisplay = (status) => {
        if (!status) return 'No active subscription';
        return status.charAt(0).toUpperCase() + status.slice(1).replace('_', ' ');
    };

    const currentSubscription = getCurrentSubscription();
    const isUser = user?.account_type === 'user';
    const hasActiveSubscription = user?.subscription_status === 'active';

    // Plans other than the caller's current one — powers the "Change Plan"
    // section for talent/agency users. Talent → offer Agency Tier1/Tier2.
    // Agency Tier1 → offer Talent + Agency Tier2. Etc.
    const alternatePlans = (() => {
        if (isUser) return [];
        const currentKey = user?.account_type === 'agency'
            ? `agency_${user?.agency_tier || 'tier1'}`
            : 'talent';
        return Object.entries(SUBSCRIPTIONS)
            .filter(([key]) => key !== currentKey)
            .map(([key, plan]) => ({
                key,
                plan,
                accountType: key.startsWith('agency_') ? 'agency' : 'talent',
                agencyTier: key.startsWith('agency_') ? key.replace('agency_', '') : null,
                loadingKey: key.startsWith('agency_') ? `agency-${key.replace('agency_', '')}` : 'talent',
            }));
    })();

    return (
        <div className="appShell">
            <SettingsLayout onNavigateToMainProfile={onNavigateToMainProfile}>
                <div className="settings-header">
                    <h1>Subscription</h1>
                </div>

                {/* Error/Success Messages */}
                {error && (
                    <div style={{ 
                        backgroundColor: '#442222', 
                        color: '#ff6b6b',
                        padding: '12px', 
                        borderRadius: '8px',
                        marginBottom: '16px'
                    }}>
                        {error}
                    </div>
                )}

                {success && (
                    <div style={{ 
                        backgroundColor: '#224422', 
                        color: '#6bff6b',
                        padding: '12px', 
                        borderRadius: '8px',
                        marginBottom: '16px'
                    }}>
                        {success}
                    </div>
                )}

                {/* User Account - Show Subscription Options */}
                {isUser && (
                    <div className="settings-section">
                        <h2 className="settings-section-title">Choose Your Subscription</h2>
                        {postingHint ? (
                            <p role="status" style={{
                                color: '#cfe2ff',
                                background: 'rgba(0, 123, 255, 0.12)',
                                border: '1px solid rgba(0, 123, 255, 0.4)',
                                borderRadius: '8px',
                                padding: '10px 12px',
                                marginBottom: '20px',
                                fontSize: '14px',
                            }}>
                                Subscribe to the Talent plan to start posting.
                            </p>
                        ) : (
                            <p style={{ color: '#999', marginBottom: '20px', fontSize: '14px' }}>
                                Upgrade your account to access premium features
                            </p>
                        )}

                        {/* Talent Subscription Option (highlighted when posting needs it) */}
                        <div style={{
                            backgroundColor: '#2a2a2a',
                            borderRadius: '12px',
                            padding: '20px',
                            marginBottom: '16px',
                            border: postingHint ? '2px solid #007bff' : '1px solid #3a3a3a',
                        }}>
                            <div style={{ marginBottom: '12px' }}>
                                <h3 style={{ 
                                    color: '#e0e0e0', 
                                    fontSize: '18px', 
                                    marginBottom: '4px',
                                    fontWeight: '600'
                                }}>
                                    {SUBSCRIPTIONS.talent.name}
                                </h3>
                                <p style={{ 
                                    color: '#007bff', 
                                    fontSize: '24px', 
                                    fontWeight: 'bold',
                                    marginBottom: '8px'
                                }}>
                                    {SUBSCRIPTIONS.talent.price}
                                    <span style={{ fontSize: '14px', color: '#999' }}> / month</span>
                                </p>
                            </div>
                            <button
                                onClick={() => handleUpgrade('talent')}
                                disabled={!!loadingPlan}
                                style={{
                                    width: '100%',
                                    padding: '12px',
                                    backgroundColor: loadingPlan ? '#555' : '#007bff',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: '8px',
                                    fontSize: '16px',
                                    fontWeight: '600',
                                    cursor: loadingPlan ? 'not-allowed' : 'pointer',
                                    transition: 'background-color 0.2s',
                                }}
                                onMouseEnter={(e) => {
                                    if (!loadingPlan) e.target.style.backgroundColor = '#0056b3';
                                }}
                                onMouseLeave={(e) => {
                                    if (!loadingPlan) e.target.style.backgroundColor = '#007bff';
                                }}
                            >
                                {loadingPlan === 'talent' ? 'Opening checkout…' : 'Select Talent Subscription'}
                            </button>
                        </div>

                        {/* Agency Subscription Tier 1 Option */}
                        <div style={{
                            backgroundColor: '#2a2a2a',
                            borderRadius: '12px',
                            padding: '20px',
                            marginBottom: '16px',
                            border: '1px solid #3a3a3a',
                        }}>
                            <div style={{ marginBottom: '12px' }}>
                                <h3 style={{ 
                                    color: '#e0e0e0', 
                                    fontSize: '18px', 
                                    marginBottom: '4px',
                                    fontWeight: '600'
                                }}>
                                    {SUBSCRIPTIONS.agency_tier1.name}
                                </h3>
                                <p style={{ 
                                    color: '#007bff', 
                                    fontSize: '24px', 
                                    fontWeight: 'bold',
                                    marginBottom: '8px'
                                }}>
                                    {SUBSCRIPTIONS.agency_tier1.price}
                                    <span style={{ fontSize: '14px', color: '#999' }}> / month</span>
                                </p>
                            </div>
                            <button
                                onClick={() => handleUpgrade('agency', 'tier1')}
                                disabled={!!loadingPlan}
                                style={{
                                    width: '100%',
                                    padding: '12px',
                                    backgroundColor: loadingPlan ? '#555' : '#007bff',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: '8px',
                                    fontSize: '16px',
                                    fontWeight: '600',
                                    cursor: loadingPlan ? 'not-allowed' : 'pointer',
                                    transition: 'background-color 0.2s',
                                }}
                                onMouseEnter={(e) => {
                                    if (!loadingPlan) e.target.style.backgroundColor = '#0056b3';
                                }}
                                onMouseLeave={(e) => {
                                    if (!loadingPlan) e.target.style.backgroundColor = '#007bff';
                                }}
                            >
                                {loadingPlan === 'agency-tier1' ? 'Opening checkout…' : 'Select Agency Tier 1'}
                            </button>
                        </div>

                        {/* Agency Subscription Tier 2 Option */}
                        <div style={{
                            backgroundColor: '#2a2a2a',
                            borderRadius: '12px',
                            padding: '20px',
                            border: '1px solid #3a3a3a',
                        }}>
                            <div style={{ marginBottom: '12px' }}>
                                <h3 style={{ 
                                    color: '#e0e0e0', 
                                    fontSize: '18px', 
                                    marginBottom: '4px',
                                    fontWeight: '600'
                                }}>
                                    {SUBSCRIPTIONS.agency_tier2.name}
                                </h3>
                                <p style={{ 
                                    color: '#28a745', 
                                    fontSize: '24px', 
                                    fontWeight: 'bold',
                                    marginBottom: '8px'
                                }}>
                                    {SUBSCRIPTIONS.agency_tier2.price}
                                    <span style={{ fontSize: '14px', color: '#999' }}> / month</span>
                                </p>
                            </div>
                            <button
                                onClick={() => handleUpgrade('agency', 'tier2')}
                                disabled={!!loadingPlan}
                                style={{
                                    width: '100%',
                                    padding: '12px',
                                    backgroundColor: loadingPlan ? '#555' : '#28a745',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: '8px',
                                    fontSize: '16px',
                                    fontWeight: '600',
                                    cursor: loadingPlan ? 'not-allowed' : 'pointer',
                                    transition: 'background-color 0.2s',
                                }}
                                onMouseEnter={(e) => {
                                    if (!loadingPlan) e.target.style.backgroundColor = '#218838';
                                }}
                                onMouseLeave={(e) => {
                                    if (!loadingPlan) e.target.style.backgroundColor = '#28a745';
                                }}
                            >
                                {loadingPlan === 'agency-tier2' ? 'Opening checkout…' : 'Select Agency Tier 2'}
                            </button>
                        </div>
                    </div>
                )}

                {/* Paid Account — single card summarising the current plan, plus
                    Change Plan below for one-click switching. */}
                {!isUser && currentSubscription && (
                    <>
                        <div className="settings-section">
                            <h2 className="settings-section-title">Your Subscription</h2>

                            <div style={{
                                backgroundColor: '#2a2a2a',
                                borderRadius: '12px',
                                padding: '20px',
                                border: '2px solid #007bff',
                            }}>
                                <div style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    marginBottom: '12px',
                                    gap: '8px'
                                }}>
                                    <FiCheck size={24} color="#6bff6b" />
                                    <h3 style={{
                                        color: '#e0e0e0',
                                        fontSize: '18px',
                                        fontWeight: '600',
                                        margin: 0
                                    }}>
                                        {currentSubscription.name}
                                    </h3>
                                </div>

                                <p style={{
                                    color: '#007bff',
                                    fontSize: '28px',
                                    fontWeight: 'bold',
                                    marginBottom: '12px'
                                }}>
                                    {currentSubscription.price}
                                    <span style={{ fontSize: '14px', color: '#999' }}> / month</span>
                                </p>

                                <div style={{
                                    color: '#b0b0b0',
                                    fontSize: '14px',
                                    marginBottom: '16px'
                                }}>
                                    <p style={{ margin: '4px 0' }}>
                                        <strong>Status:</strong>{' '}
                                        <span style={{ color: getStatusColor(user?.subscription_status) }}>
                                            {getStatusDisplay(user?.subscription_status)}
                                        </span>
                                    </p>
                                    {hasActiveSubscription && user?.subscription_current_period_end && (
                                        <p style={{ margin: '4px 0' }}>
                                            <strong>Next Billing Date:</strong>{' '}
                                            {new Date(user.subscription_current_period_end).toLocaleDateString('en-US', {
                                                year: 'numeric',
                                                month: 'long',
                                                day: 'numeric'
                                            })}
                                        </p>
                                    )}
                                </div>

                                {hasActiveSubscription && (
                                    <button
                                        onClick={handleCancelSubscription}
                                        disabled={paymentLoading}
                                        style={{
                                            width: '100%',
                                            padding: '12px',
                                            backgroundColor: 'transparent',
                                            color: '#ff6b6b',
                                            border: '1px solid #ff6b6b',
                                            borderRadius: '8px',
                                            fontSize: '14px',
                                            fontWeight: '600',
                                            cursor: paymentLoading ? 'not-allowed' : 'pointer',
                                        }}
                                    >
                                        {paymentLoading ? 'Processing…' : 'Cancel Subscription'}
                                    </button>
                                )}

                                <p style={{
                                    color: '#666',
                                    fontSize: '12px',
                                    marginTop: '12px',
                                    textAlign: 'center'
                                }}>
                                    Powered by Stripe • Secure payment processing
                                </p>
                            </div>
                        </div>

                        {/* Change Plan — one-click switch to a different tier. Stripe
                            takes over for payment; the webhook cancels the old
                            subscription and swaps account_type after payment succeeds. */}
                        {alternatePlans.length > 0 && (
                            <div className="settings-section">
                                <h2 className="settings-section-title">Change Plan</h2>
                                <p style={{ color: '#999', marginBottom: '16px', fontSize: '14px' }}>
                                    Switching cancels your current subscription and starts the new one. Unused time on the old plan is credited to your account by Stripe.
                                </p>

                                {alternatePlans.map(({ key, plan, accountType, agencyTier, loadingKey }) => (
                                    <div key={key} style={{
                                        backgroundColor: '#2a2a2a',
                                        borderRadius: '12px',
                                        padding: '20px',
                                        marginBottom: '16px',
                                        border: '1px solid #3a3a3a',
                                    }}>
                                        <div style={{ marginBottom: '12px' }}>
                                            <h3 style={{
                                                color: '#e0e0e0',
                                                fontSize: '18px',
                                                marginBottom: '4px',
                                                fontWeight: '600'
                                            }}>
                                                {plan.name}
                                            </h3>
                                            <p style={{
                                                color: '#007bff',
                                                fontSize: '24px',
                                                fontWeight: 'bold',
                                                marginBottom: '8px'
                                            }}>
                                                {plan.price}
                                                <span style={{ fontSize: '14px', color: '#999' }}> / month</span>
                                            </p>
                                        </div>
                                        <button
                                            onClick={() => handleUpgrade(accountType, agencyTier)}
                                            disabled={!!loadingPlan}
                                            style={{
                                                width: '100%',
                                                padding: '12px',
                                                backgroundColor: loadingPlan ? '#555' : '#007bff',
                                                color: '#fff',
                                                border: 'none',
                                                borderRadius: '8px',
                                                fontSize: '16px',
                                                fontWeight: '600',
                                                cursor: loadingPlan ? 'not-allowed' : 'pointer',
                                                transition: 'background-color 0.2s',
                                            }}
                                        >
                                            {loadingPlan === loadingKey ? 'Opening checkout…' : `Switch to ${plan.name}`}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                )}
            </SettingsLayout>
            {checkout && <EmbeddedCheckoutModal checkout={checkout} onClose={() => setCheckout(null)} />}
            <NoticeDialog
                open={!!notice}
                title={notice?.title}
                message={notice?.message}
                onClose={() => setNotice(null)}
            />
            <BottomNav onNavigate={onNavigate} />
        </div>
    );
}
