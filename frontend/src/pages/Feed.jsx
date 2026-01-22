import TopBar from "../components/layout/TopBar";
import BottomNav from "../components/layout/BottomNav";
import FeedItem from "../features/posts/FeedItem";
import { useRef, useState } from "react";
import { FiSettings, FiX, FiEye, FiSliders, FiCreditCard, FiUsers, FiGift, FiHelpCircle } from "react-icons/fi";

import "../styles/Feed.css";

const feedData = [
    {
        id: 1,
        creatorName: "Nova",
        creatorGenre: "Travel",
        videoSrc: "/videos/Cars.mp4",
        mediaTitle: "Morning Drive",
    },
    {
        id: 2,
        creatorName: "Kai",
        creatorGenre: "Cooking",
        videoSrc: "/videos/Cooking.mp4",
        mediaTitle: "Quick Recipe",
    },
    {
        id: 3,
        creatorName: "Mila",
        creatorGenre: "Cats",
        videoSrc: "/videos/cattraining.mp4",
        mediaTitle: "Cat Training",
    },
    {
        id: 4,
        creatorName: "Jules",
        creatorGenre: "Dogs",
        videoSrc: "/videos/DogTraining.mp4",
        mediaTitle: "Dog Training",
    },
    {
        id: 5,
        creatorName: "Rowan",
        creatorGenre: "Content",
        videoSrc: "/videos/contentcreator.mp4",
        mediaTitle: "Behind the Scenes",
    },
];


export default function Feed({ onNavigateToSettings, onNavigate, onMenuNavigate, onProfileClick }) {
    const feedRef = useRef(null);
    const [activeIndex, setActiveIndex] = useState(0);
    const [sidebarOpen, setSidebarOpen] = useState(false);

    const handleMenuItemClick = (page) => {
        setSidebarOpen(false);
        if (onMenuNavigate) {
            onMenuNavigate(page);
        }
    };

    const handleSettingsClick = () => {
        setSidebarOpen(false);
        if (onNavigateToSettings) {
            onNavigateToSettings();
        }
    };

    return (
        <div className="appShell">

            <div className="feedViewport">
                {/* Top overlay */}
                <div className="topBarOverlay">
                    <TopBar 
                        showAdminButton={true} 
                        onMenuClick={() => setSidebarOpen(true)} 
                    />
                </div>

                {/* Scrolling feed */}
                <div
                    className="feedScroll"
                    ref={feedRef}
                    onScroll={() => {
                        if (!feedRef.current) return;

                        const index = Math.round(
                            feedRef.current.scrollTop / feedRef.current.clientHeight
                        );

                        setActiveIndex(index);
                    }}
                >

                    {feedData.map((post, index) => (
                        <div key={post.id} className="feedPage">
                            <FeedItem
                                post={post}
                                isActive={index === activeIndex}
                                onProfileClick={onProfileClick}
                            />
                        </div>
                    ))}


                </div>

                {/* Bottom nav (in layout, pushes content) */}
                <BottomNav onNavigate={onNavigate} />

                {/* Sidebar Overlay */}
                {sidebarOpen && (
                    <div 
                        className="sidebarOverlay" 
                        onClick={() => setSidebarOpen(false)} 
                    />
                )}

                {/* Sidebar */}
                <div className={`sidebar ${sidebarOpen ? "sidebar--open" : ""}`}>
                    <div className="sidebarHeader">
                        <span className="sidebarTitle">Menu</span>
                        <button 
                            className="sidebarClose" 
                            onClick={() => setSidebarOpen(false)}
                        >
                            <FiX size={20} />
                        </button>
                    </div>
                    <div className="sidebarContent">
                        <button className="sidebarItem" onClick={handleSettingsClick}>
                            <FiSettings size={18} />
                            <span>Settings</span>
                        </button>
                        <button className="sidebarItem" onClick={() => handleMenuItemClick("profileVisibility")}>
                            <FiEye size={18} />
                            <span>Profile Visibility</span>
                        </button>
                        <button className="sidebarItem" onClick={() => handleMenuItemClick("feedPreferences")}>
                            <FiSliders size={18} />
                            <span>Feed Preferences</span>
                        </button>
                        <button className="sidebarItem" onClick={() => handleMenuItemClick("subscription")}>
                            <FiCreditCard size={18} />
                            <span>Subscription</span>
                        </button>
                        <button className="sidebarItem" onClick={() => handleMenuItemClick("switchAccount")}>
                            <FiUsers size={18} />
                            <span>Switch to Group Account</span>
                        </button>
                        <button className="sidebarItem" onClick={() => handleMenuItemClick("referralEarnings")}>
                            <FiGift size={18} />
                            <span>Referral Earnings</span>
                        </button>
                        <button className="sidebarItem" onClick={() => handleMenuItemClick("support")}>
                            <FiHelpCircle size={18} />
                            <span>Support</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
