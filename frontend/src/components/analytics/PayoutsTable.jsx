import { useState } from "react";
import { FiUser } from "react-icons/fi";
import "../../styles/AdminAnalytics.css";

export default function PayoutsTable({ payouts }) {
    const [sortField, setSortField] = useState("date");
    const [sortDirection, setSortDirection] = useState("desc");
    const [searchTerm, setSearchTerm] = useState("");

    const handleSort = (field) => {
        if (sortField === field) {
            setSortDirection(sortDirection === "asc" ? "desc" : "asc");
        } else {
            setSortField(field);
            setSortDirection("desc");
        }
    };

    const filteredPayouts = payouts.filter(payout =>
        payout.talentName.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const sortedPayouts = [...filteredPayouts].sort((a, b) => {
        let aVal = a[sortField];
        let bVal = b[sortField];

        if (sortField === "date") {
            aVal = new Date(aVal);
            bVal = new Date(bVal);
        }

        if (aVal < bVal) return sortDirection === "asc" ? -1 : 1;
        if (aVal > bVal) return sortDirection === "asc" ? 1 : -1;
        return 0;
    });

    const formatDate = (dateString) => {
        const date = new Date(dateString);
        return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    };

    return (
        <div className="payouts-table-container">
            <div className="payouts-table-header">
                <h2>Recent Payouts</h2>
                <input
                    type="text"
                    placeholder="Search talent..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="payouts-search"
                />
            </div>
            
            <div className="table-wrapper">
                <table className="payouts-table">
                    <thead>
                        <tr>
                            <th onClick={() => handleSort("talentName")} className="sortable">
                                Talent {sortField === "talentName" && (sortDirection === "asc" ? "↑" : "↓")}
                            </th>
                            <th onClick={() => handleSort("referralCount")} className="sortable">
                                Ref {sortField === "referralCount" && (sortDirection === "asc" ? "↑" : "↓")}
                            </th>
                            <th onClick={() => handleSort("amount")} className="sortable">
                                Amt {sortField === "amount" && (sortDirection === "asc" ? "↑" : "↓")}
                            </th>
                            <th onClick={() => handleSort("date")} className="sortable">
                                Date {sortField === "date" && (sortDirection === "asc" ? "↑" : "↓")}
                            </th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {sortedPayouts.map((payout) => (
                            <tr key={payout.id}>
                                <td>
                                    <div className="talent-cell">
                                        <span className="talent-avatar">
                                            <FiUser size={20} />
                                        </span>
                                        <span>{payout.talentName}</span>
                                    </div>
                                </td>
                                <td className="text-center">{payout.referralCount}</td>
                                <td className="amount">${payout.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                                <td>{formatDate(payout.date)}</td>
                                <td>
                                    <span className={`status-badge status-${payout.status}`}>
                                        {payout.status}
                                    </span>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
