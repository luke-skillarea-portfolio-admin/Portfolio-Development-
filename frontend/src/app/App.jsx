import { useState } from "react";
import Feed from "../pages/Feed";
import AdminAnalytics from "../pages/AdminAnalytics";
import Profile from "../pages/Profile";

export default function App() {
    const [currentPage, setCurrentPage] = useState("profile");

    if (currentPage === "admin") {
        return <AdminAnalytics onNavigateToFeed={() => setCurrentPage("feed")} />;
    }

    if (currentPage === "profile") {
        return <Profile onNavigateToFeed={() => setCurrentPage("feed")} />;
    }

    return <Feed onNavigateToAdmin={() => setCurrentPage("admin")} />;
}
