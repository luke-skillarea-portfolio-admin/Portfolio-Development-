import { useState, useEffect } from "react";
import BottomNav from "../components/layout/BottomNav";
import { favoritesAPI } from "../services/api";
import { FiArrowLeft, FiHeart, FiPlay, FiLoader } from "react-icons/fi";
import "../styles/Favorites.css";

export default function Favorites({ onNavigateBack, onNavigate, onVideoSelect }) {
    const [favorites, setFavorites] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        fetchFavorites();
    }, []);

    const fetchFavorites = async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await favoritesAPI.getMyFavorites();
            setFavorites(data.favorites || []);
        } catch (err) {
            console.error('Failed to fetch favorites:', err.message);
            setError('Could not load favorites');
        } finally {
            setLoading(false);
        }
    };

    const handleRemoveFavorite = async (videoId) => {
        try {
            await favoritesAPI.toggleFavorite(videoId);
            setFavorites(prev => prev.filter(fav => fav.video !== videoId));
        } catch (err) {
            console.error('Failed to remove favorite:', err.message);
        }
    };

    const handleVideoClick = (videoData) => {
        if (videoData && onVideoSelect) {
            // Navigate to feed with this video
            onVideoSelect(videoData.id);
        }
    };

    return (
        <div className="appShell">
            <div className="favorites-page">
                <div className="favorites-top-bar">
                    <button className="back-button" onClick={onNavigateBack}>
                        <FiArrowLeft size={20} />
                    </button>
                    <span className="favorites-title">Favorites</span>
                    <div style={{ width: 40 }} />
                </div>

                <main className="favorites-content">
                    {loading ? (
                        <div className="favorites-loading">
                            <FiLoader size={32} className="spin" />
                            <p>Loading favorites...</p>
                        </div>
                    ) : error ? (
                        <div className="favorites-empty">
                            <FiHeart size={48} />
                            <p>{error}</p>
                            <button className="retry-btn" onClick={fetchFavorites}>
                                Retry
                            </button>
                        </div>
                    ) : favorites.length === 0 ? (
                        <div className="favorites-empty">
                            <FiHeart size={48} />
                            <h3>No favorites yet</h3>
                            <p>Long press on any video and tap "Favorite" to save it here</p>
                        </div>
                    ) : (
                        <div className="favorites-grid">
                            {favorites.map((fav) => (
                                <div 
                                    key={fav.id} 
                                    className="favorite-item"
                                    onClick={() => handleVideoClick(fav.video_data)}
                                >
                                    <video
                                        src={fav.video_data?.stream_url || fav.video_data?.video_url}
                                        className="favorite-thumbnail"
                                        muted
                                        preload="metadata"
                                    />
                                    <div className="favorite-overlay">
                                        <FiPlay size={24} />
                                    </div>
                                    <div className="favorite-info">
                                        <span className="favorite-username">
                                            @{fav.video_data?.user_username}
                                        </span>
                                        {fav.video_data?.title && (
                                            <span className="favorite-video-title">
                                                {fav.video_data.title}
                                            </span>
                                        )}
                                    </div>
                                    <button 
                                        className="remove-favorite-btn"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleRemoveFavorite(fav.video);
                                        }}
                                    >
                                        <FiHeart size={16} fill="#ef4444" color="#ef4444" />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </main>

                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}
