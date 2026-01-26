import BottomNav from "../components/layout/BottomNav";
import VideoUpload from "../components/Feed/VideoUpload";

import "../styles/Feed.css";

export default function Post({ onNavigate }) {
  return (
    <div className="appShell">
      <div className="feedViewport">
        <div style={{ padding: 16 }}>
          <VideoUpload onUpload={() => onNavigate && onNavigate("feed")} />
        </div>
      </div>

      <BottomNav onNavigate={onNavigate} />
    </div>
  );
}
