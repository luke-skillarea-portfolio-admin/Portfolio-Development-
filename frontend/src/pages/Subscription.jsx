import { useState, useEffect } from "react";
import { useAuth } from "../hooks/useAuth";
import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";
import { FiArrowLeft, FiCheck, FiCreditCard } from "react-icons/fi";
import { SettingsLayout } from "../components/layout/SettingsLayout";
import { authAPI } from "../services/api";

export default function Subscription({ onNavigateToMainProfile, onNavigate }) {
    const { user, checkAuth } = useAuth();
    const [loading, setLoading] = useState(false);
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

    const handleUpgrade = async (accountType, agencyTier = null) => {
        if (loading) return;
        
        setError('');
        setSuccess('');
        setLoading(true);

        try {
            await authAPI.upgradeAccount(accountType, agencyTier);
            await checkAuth(); // Refresh user data
            const subscriptionName = accountType === 'agency' 
                ? SUBSCRIPTIONS[`agency_${agencyTier}`].name
                : SUBSCRIPTIONS[accountType].name;
            setSuccess(`Successfully upgraded to ${subscriptionName}!`);
        } catch (err) {
            setError(err?.message || 'Failed to upgrade account');
        } finally {
            setLoading(false);
        }
    };

    const getAccountTypeDisplay = (accountType) => {
        const typeMap = {
            "user": "User",
            "talent": "Talent",
            "agency": "Agency",
            "agency_talent": "Agency Talent",
        };
        return typeMap[accountType] || accountType;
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

    const currentSubscription = getCurrentSubscription();
    const isUser = user?.account_type === 'user';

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
                        <p style={{ color: '#999', marginBottom: '20px', fontSize: '14px' }}>
                            Upgrade your account to access premium features
                        </p>

                        {/* Talent Subscription Option */}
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
                                disabled={loading}
                                style={{
                                    width: '100%',
                                    padding: '12px',
                                    backgroundColor: loading ? '#555' : '#007bff',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: '8px',
                                    fontSize: '16px',
                                    fontWeight: '600',
                                    cursor: loading ? 'not-allowed' : 'pointer',
                                    transition: 'background-color 0.2s',
                                }}
                                onMouseEnter={(e) => {
                                    if (!loading) e.target.style.backgroundColor = '#0056b3';
                                }}
                                onMouseLeave={(e) => {
                                    if (!loading) e.target.style.backgroundColor = '#007bff';
                                }}
                            >
                                {loading ? 'Processing...' : 'Select Talent Subscription'}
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
                                disabled={loading}
                                style={{
                                    width: '100%',
                                    padding: '12px',
                                    backgroundColor: loading ? '#555' : '#007bff',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: '8px',
                                    fontSize: '16px',
                                    fontWeight: '600',
                                    cursor: loading ? 'not-allowed' : 'pointer',
                                    transition: 'background-color 0.2s',
                                }}
                                onMouseEnter={(e) => {
                                    if (!loading) e.target.style.backgroundColor = '#0056b3';
                                }}
                                onMouseLeave={(e) => {
                                    if (!loading) e.target.style.backgroundColor = '#007bff';
                                }}
                            >
                                {loading ? 'Processing...' : 'Select Agency Tier 1'}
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
                                disabled={loading}
                                style={{
                                    width: '100%',
                                    padding: '12px',
                                    backgroundColor: loading ? '#555' : '#28a745',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: '8px',
                                    fontSize: '16px',
                                    fontWeight: '600',
                                    cursor: loading ? 'not-allowed' : 'pointer',
                                    transition: 'background-color 0.2s',
                                }}
                                onMouseEnter={(e) => {
                                    if (!loading) e.target.style.backgroundColor = '#218838';
                                }}
                                onMouseLeave={(e) => {
                                    if (!loading) e.target.style.backgroundColor = '#28a745';
                                }}
                            >
                                {loading ? 'Processing...' : 'Select Agency Tier 2'}
                            </button>
                        </div>
                    </div>
                )}

                {/* Non-User Account - Show Current Subscription */}
                {!isUser && currentSubscription && (
                    <>
                        <div className="settings-section">
                            <h2 className="settings-section-title">Current Subscription</h2>
                            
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
                                    marginBottom: '4px'
                                }}>
                                    {currentSubscription.price}
                                    <span style={{ fontSize: '14px', color: '#999' }}> / month</span>
                                </p>
                                
                                <div style={{ 
                                    color: '#b0b0b0', 
                                    fontSize: '14px',
                                    marginTop: '12px'
                                }}>
                                    <p style={{ margin: '4px 0' }}>
                                        <strong>Account Type:</strong> {getAccountTypeDisplay(user?.account_type)}
                                    </p>
                                    <p style={{ margin: '4px 0' }}>
                                        <strong>Status:</strong> <span style={{ color: '#6bff6b' }}>Active</span>
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="settings-section">
                            <h2 className="settings-section-title">Current Balance</h2>
                            
                            <div style={{
                                backgroundColor: '#2a2a2a',
                                borderRadius: '12px',
                                padding: '20px',
                                border: '1px solid #3a3a3a',
                            }}>
                                <div style={{ 
                                    display: 'flex', 
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    marginBottom: '16px'
                                }}>
                                    <div>
                                        <p style={{ 
                                            color: '#b0b0b0', 
                                            fontSize: '14px',
                                            margin: '0 0 4px 0'
                                        }}>
                                            Amount Due
                                        </p>
                                        <p style={{ 
                                            color: '#e0e0e0', 
                                            fontSize: '32px', 
                                            fontWeight: 'bold',
                                            margin: 0
                                        }}>
                                            {currentSubscription.price}
                                        </p>
                                    </div>
                                    <FiCreditCard size={40} color="#007bff" />
                                </div>
                                
                                <p style={{ 
                                    color: '#999', 
                                    fontSize: '14px',
                                    marginBottom: '16px'
                                }}>
                                    Next billing date: Coming soon
                                </p>
                                
                                <button
                                    disabled
                                    style={{
                                        width: '100%',
                                        padding: '12px',
                                        backgroundColor: '#555',
                                        color: '#999',
                                        border: 'none',
                                        borderRadius: '8px',
                                        fontSize: '16px',
                                        fontWeight: '600',
                                        cursor: 'not-allowed',
                                    }}
                                >
                                    Payment Feature Coming Soon
                                </button>
                                
                                <p style={{ 
                                    color: '#666', 
                                    fontSize: '12px',
                                    marginTop: '12px',
                                    textAlign: 'center'
                                }}>
                                    Stripe payment integration will be available soon
                                </p>
                            </div>
                        </div>
                    </>
                )}
            </SettingsLayout>
            <BottomNav onNavigate={onNavigate} />
        </div>
    );
}
