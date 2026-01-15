import BottomNav from "../components/layout/BottomNav";
import { useRef, useState, useEffect } from "react";
import { Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useLocation } from "react-router-dom";
import "../styles/Profile.css";

import MediaGrid from "../features/profile/MediaGrid";

const mockUser = {
    username: "ashton",
    firstName: "Ashton",
    lastName: "Irwin",
    collabCount: 6565,
    bio: "Hello, Ashton here building a great application called Portfolio.",
};

export default function Profile() {
    const [userMedia, setUserMedia] = useState([]);
    const [viewMode, setViewMode] = useState("latest");
    const navigate = useNavigate();
    const fileInputRef = useRef(null);

    const location = useLocation();
    const hasOpenedUploader = useRef(false);
    useEffect(() => {
        if (location.state?.openUploader && !hasOpenedUploader.current) {
            hasOpenedUploader.current = true;
            fileInputRef.current?.click();

            window.history.replaceState({}, document.title);
        }
    }, [location.state]);

    function handleFileSelect(e) {
        const file = e.target.files[0];
        if (!file) return;

        const mediaObject = {
            id: crypto.randomUUID(),
            type: file.type.startsWith("video") ? "video" : "image",
            src: URL.createObjectURL(file),
            title: file.name,
            createdAt: new Date(),
        };

        setUserMedia(prev => [mediaObject, ...prev]);
    }

    return (
        <div className="appShell">
            <div className="appViewport">
                <div className="userAccountPage">
                    <input
                        type="file"
                        accept="video/*,image/*"
                        ref={fileInputRef}
                        hidden
                        onChange={handleFileSelect}
                    />
                    {/* Header */}
                    <header className="profileHeader">
                        <button
                            className="backBtn"
                            onClick={() => navigate("/")}
                        >
                            ←
                        </button>


                        <span className="username">@{mockUser.username}</span>

                        <div className="headerRight">
                            <div className="collabBlock">
                                <Users size={18} />
                                <span className="collabCount">{mockUser.collabCount}</span>
                            </div>

                            <div className="avatar" />
                        </div>
                    </header>

                    {/* Bio */}
                    <section className="bioSection">
                        <p>{mockUser.bio} </p>
                    </section>
                    <div className="viewControls">
                        <div className="viewTabs">
                            <button
                                className={viewMode === "favorites" ? "active" : ""}
                                onClick={() => setViewMode("favorites")}
                            >
                                Favorites
                            </button>

                            <button
                                className={viewMode === "categorize" ? "active" : ""}
                                onClick={() => setViewMode("categorize")}
                            >
                                Categorize
                            </button>

                            <button
                                className={viewMode === "latest" ? "active" : ""}
                                onClick={() => setViewMode("latest")}
                            >
                                Latest
                            </button>
                        </div>

                        {userMedia.length > 0 && (
                            <button
                                className="addPostBtn"
                                onClick={() => fileInputRef.current.click()}
                                aria-label="Add post"
                            >
                                +
                            </button>
                        )}
                    </div>



                    {/* Content placeholder */}
                    <main className="accountContent">
                        {userMedia.length === 0 ? (
                            <div className="emptyState">
                                <button
                                    className="emptyIconBtn"
                                    onClick={() => fileInputRef.current.click()}
                                >
                                    +
                                </button>

                                <h3 className="emptyTitle">Create your first post</h3>

                                <p className="emptySubtitle">
                                    Share your work so others can discover you.
                                </p>
                            </div>
                        ) : (
                            <MediaGrid media={userMedia} />
                        )}
                    </main>

                    <BottomNav variant="profile" />
                </div>
            </div>
        </div>
    );
}
