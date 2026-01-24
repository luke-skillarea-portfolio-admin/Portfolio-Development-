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


export default function Feed({ onNavigate, onProfileClick }) {
    const feedRef = useRef(null);
    const [activeIndex, setActiveIndex] = useState(0);

    return (
        <div className="appShell">

            <div className="feedViewport">
                {/* Top overlay */}
                <div className="topBarOverlay">
                    <TopBar/>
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

                </div>
            </div>
    );
}
