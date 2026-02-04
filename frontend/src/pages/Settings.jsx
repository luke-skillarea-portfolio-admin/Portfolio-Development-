import { useState, useEffect } from "react";
import { useAuth } from "../hooks/useAuth";
import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";
import { FiArrowLeft } from "react-icons/fi";
import FooterLogo from "../assets/FooterLogo.png";

export default function Settings({ onNavigate, onNavigateToMainProfile, onNavigateToAdmin }) {
    const { user, logout } = useAuth();

    const isAdmin = user?.account_type === 'admin';



    const handleLogout = async () => {
        await logout();
        // After logout, user will be null and App.jsx will show Auth page
    };

    // Get account type display - use account_type_display from backend if available, otherwise format account_type
    const getAccountTypeDisplay = () => {
        if (user?.account_type_display) {
            return user.account_type_display;
        }
        if (user?.account_type) {
            const typeMap = {
                "user": "User",
                "talent": "Talent",
                "agency": "Agency",
                "agency_talent": "Agency Talent",
                "admin": "Admin"
            };
            return typeMap[user.account_type] || user.account_type;
        }
        return "N/A";
    };

    return (
        <div className="appShell">
            <div className="settings-page">
                <div className="settings-top-bar">
                    <button className="back-button" onClick={onNavigateToMainProfile}>
                        <FiArrowLeft size={20} />
                    </button>
                </div>

                <main className="settings-content">
                    <div className="settings-header">
                        <h1>Settings</h1>
                    </div>

                    {/* User Info Section */}
                    <div className="settings-section">
                        <h2 className="settings-section-title">Account Information</h2>
                        <div className="user-info-card">
                            <div className="user-info-item">
                                <span className="user-info-label">Username</span>
                                <span className="user-info-value">{user?.username || "N/A"}</span>
                            </div>
                            <div className="user-info-item">
                                <span className="user-info-label">Email</span>
                                <span className="user-info-value">{user?.email || "N/A"}</span>
                            </div>
                            <div className="user-info-item">
                                <span className="user-info-label">Account Type</span>
                                <span className="user-info-value">{getAccountTypeDisplay()}</span>
                            </div>
                        </div>
                    </div>



                    {/* Actions Section */}
                    <div className="settings-section">
                        <h2 className="settings-section-title">Actions</h2>
                        <div className="settings-actions">
                            {isAdmin && (
                                <button 
                                    className="settings-button admin-button"
                                    onClick={onNavigateToAdmin}
                                >
                                    Admin Analytics
                                </button>
                            )}
                            <button 
                                className="settings-button logout-button"
                                onClick={handleLogout}
                            >
                                Log Out
                            </button>
                        </div>
                    </div>
                </main>

                <hr className="footer-line" />
                <div className="footer-logo-container">
                    <img 
                    src={FooterLogo}
                    className="footer-logo" 
                    />
                </div>

                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}
