import { useState } from "react";
import "../styles/ProfilePage.css";

export default function Profile({ onNavigateToFeed }) {
    return (
        <div className="profile-signup-page">
            <div className="header">
                <h1>Welcome to Portfolio!</h1>
            </div>
            <div className="account-creation">
                <input type="email" placeholder="Enter email"></input>
                <input type="password" placeholder="Enter password"></input>
                <div className="button-segment">
                    <button onClick={onNavigateToFeed}>Login</button>
                    <button onClick={onNavigateToFeed}>Create Account</button>
                </div>
            </div>
        </div>
    );
}
