import { useState } from "react";
import Feed from "../pages/Feed";
import AdminAnalytics from "../pages/AdminAnalytics";

export default function App() {
    const [currentPage, setCurrentPage] = useState("feed");

    if (currentPage === "admin") {
        return <AdminAnalytics onNavigateToFeed={() => setCurrentPage("feed")} />;
    }

    return <Feed onNavigateToAdmin={() => setCurrentPage("admin")} />;
}
