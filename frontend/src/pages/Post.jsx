import { useAuth } from "../hooks/useAuth";
import BottomNav from "../components/layout/BottomNav";
import VideoUpload from "../components/Feed/VideoUpload";

import "../styles/Feed.css";

export default function Post({ onNavigate }) {
  const { user } = useAuth();
  // Backend allows posting only for talent + agency_talent (VideoUploadView /
  // PhotoUploadView both return 403 for other account types). Keep this list
  // in lockstep — otherwise agency users would see the composer and then eat
  // a 403 on submit.
  const canPost = ["talent", "agency_talent"].includes(user?.account_type);

  return (
    <div className="appShell">
      <div className="feedViewport">
        {/*
          The feedViewport is 100dvh and BottomNav is position:fixed on top of it.
          Make this container scroll and reserve enough bottom padding (nav ≈ 64px
          + safe-area) so the Post button never hides behind the nav.
        */}
        <div
          style={{
            height: '100%',
            overflowY: 'auto',
            padding: '16px 16px calc(96px + env(safe-area-inset-bottom))',
            boxSizing: 'border-box',
          }}
        >
          {!canPost ? (
            <div className="uploadCard">
              <div className="uploadHeader">
                <h2>Posting disabled</h2>
                <p style={{ marginTop: 8 }}>
                  Only Talent, Agency Talent, and Agency accounts can post
                  content.
                </p>
              </div>
            </div>
          ) : (
            <VideoUpload onUpload={() => onNavigate && onNavigate("feed")} />
          )}
        </div>
      </div>

      <BottomNav onNavigate={onNavigate} />
    </div>
  );
}
