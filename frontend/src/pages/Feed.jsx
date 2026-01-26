import TopBar from "../components/layout/TopBar";
import BottomNav from "../components/layout/BottomNav";
import VideoFeed from "../components/Feed/VideoFeed";

import "../styles/Feed.css";

function Feed({ onNavigate }) {
  return (
    <div className="appShell">
      <div className="feedViewport">
        <div className="topBarOverlay">
          <TopBar />
        </div>
        <VideoFeed />
      </div>
      <BottomNav onNavigate={onNavigate} />
    </div>
  );
}

export default Feed;