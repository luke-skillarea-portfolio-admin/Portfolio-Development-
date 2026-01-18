import { useState } from "react";
import { FiMinusCircle, FiStar, FiAward, FiZap } from "react-icons/fi";
import "../../styles/AdminAnalytics.css";

export default function ReferralPanel({ referralData }) {
    const [selectedCategory, setSelectedCategory] = useState(null);
    const [timeFilter, setTimeFilter] = useState("all_time");

    const categories = [
        { key: "zeroReferrals", label: "0 Referrals", color: "gray", icon: FiMinusCircle },
        { key: "oneReferral", label: "1 Referral", color: "blue", icon: FiStar },
        { key: "twoReferrals", label: "2 Referrals", color: "purple", icon: FiAward },
        { key: "threePlusReferrals", label: "3+ Referrals", color: "gold", icon: FiZap }
    ];

    const totalTalents = Object.values(referralData).reduce((sum, cat) => sum + cat.count, 0);

    const getPercentage = (count) => {
        return ((count / totalTalents) * 100).toFixed(1);
    };

    return (
        <div className="referral-panel-container">
            <div className="referral-panel-header">
                <h2>Referral Earnings Panel</h2>
                <select 
                    value={timeFilter} 
                    onChange={(e) => setTimeFilter(e.target.value)}
                    className="referral-filter"
                >
                    <option value="all_time">All Time</option>
                    <option value="this_month">This Month</option>
                    <option value="this_week">This Week</option>
                    <option value="today">Today</option>
                </select>
            </div>

            <div className="referral-cards">
                {categories.map((category) => {
                    const data = referralData[category.key];
                    const percentage = getPercentage(data.count);

                    return (
                        <div
                            key={category.key}
                            className={`referral-card referral-card-${category.color} ${
                                selectedCategory === category.key ? 'active' : ''
                            }`}
                            onClick={() => setSelectedCategory(
                                selectedCategory === category.key ? null : category.key
                            )}
                        >
                            <div className="referral-card-icon">
                                {category.icon && <category.icon size={24} />}
                            </div>
                            <div className="referral-card-content">
                                <div className="referral-card-label">{category.label}</div>
                                <div className="referral-card-value">{data.count}</div>
                                <div className="referral-card-percentage">{percentage}%</div>
                            </div>
                            <div className="referral-card-bar">
                                <div 
                                    className="referral-card-bar-fill" 
                                    style={{ width: `${percentage}%` }}
                                ></div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {selectedCategory && (
                <div className="referral-details">
                    <h3>
                        {categories.find(c => c.key === selectedCategory)?.label} - Talent List
                    </h3>
                    <div className="talent-list">
                        {referralData[selectedCategory].talents.map((talent) => (
                            <div key={talent.id} className="talent-item">
                                <div className="talent-info">
                                    <span className="talent-name">{talent.name}</span>
                                    {talent.referrals !== undefined && (
                                        <span className="talent-referrals">
                                            {talent.referrals} referral{talent.referrals > 1 ? 's' : ''}
                                        </span>
                                    )}
                                </div>
                                {talent.earnings !== undefined ? (
                                    <span className="talent-earnings">
                                        ${talent.earnings.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                    </span>
                                ) : (
                                    <span className="talent-joined">
                                        Joined {new Date(talent.joined).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                                    </span>
                                )}
                            </div>
                        ))}
                        {referralData[selectedCategory].talents.length === 5 && (
                            <div className="talent-item-more">
                                + {referralData[selectedCategory].count - 5} more...
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
