import { useState, useEffect, useRef, useCallback } from "react";
import { AuthProvider, useAuth } from "../hooks/useAuth";
import { canPost, showsPostButton } from "../utils/permissions";
import { parseRoutePath, postPath, profilePath } from "../utils/links";
import Feed from "../pages/Feed";
import Post from "../pages/Post";
import AdminAnalytics from "../pages/AdminAnalytics";
import Settings from "../pages/Settings";
import Messages from "../pages/Messages";
import Auth from "../pages/Auth";
import AdminAuth from "../pages/AdminAuth";
import ProfileVisibility from "../pages/ProfileVisibility";
import FolderPage from "../pages/FolderPage";
import SubfolderPage from "../pages/SubfolderPage";
import FeedPreferences from "../pages/FeedPreferences";
import Subscription from "../pages/Subscription";
import SwitchAccount from "../pages/SwitchAccount";
import ReferralEarnings from "../pages/ReferralEarnings";
import Support from "../pages/Support";
import Favorites from "../pages/Favorites";
import UserProfile from "../pages/UserProfile";
import MainProfile from "../pages/MainProfile";
import Notifications from "../pages/Notifications";
import Search from "../pages/Search";
import PrivateFolderJoin from "../pages/PrivateFolderJoin";
import JoinAgencyTalent from "../pages/JoinAgencyTalent";
import InviteTalent from "../pages/InviteTalent";
import BioEdit from "../pages/BioEdit";
import AgencyInviteAccept from "../pages/AgencyInviteAccept";
import AgencyTalentManager from "../pages/AgencyTalentManager";
import SharedPost from "../pages/SharedPost";
import NoticeDialog from "../components/NoticeDialog";
import MessageToast from "../components/MessageToast";
import PaymentReturnNotice from "../components/PaymentReturnNotice";
import PrehomeLogo from "../assets/preHome.png";
import PreHomeAnimated from "../assets/preHome.gif";

// Pages that have their own URL (see utils/links.js). Every other page lives at "/".
const ROUTE_PAGES = { profile: "userProfile", post: "sharedPost" };

// Where the Post button leads: the composer for posting roles, the
// subscription page (with a "subscribe to post" hint) for basic users.
function postButtonPage(user) {
    if (canPost(user)) return "post";
    return showsPostButton(user) ? "subscribeToPost" : "feed";
}

function AppContent() {
    // A shareable link (/@username, /p/<type>/<id>) opened directly decides
    // the first page, so it renders straight away instead of the feed.
    const [initialRoute] = useState(() => parseRoutePath(window.location.pathname));
    const [currentPage, setCurrentPage] = useState(() => (initialRoute ? ROUTE_PAGES[initialRoute.page] : "feed"));
    // Tracks the previously-seen user id so we can distinguish a real login
    // (null -> user) from an in-place update to the user object (e.g. bio
    // save via updateBio() also refreshes `user`, which used to bounce the
    // page back to feed).
    const prevUserIdRef = useRef(null);
    const authSettledRef = useRef(false);
    const [selectedProfile, setSelectedProfile] = useState(initialRoute?.page === 'profile' ? initialRoute.username : null);
    // Post opened from a shareable link: { postType, postId }.
    const [sharedPost, setSharedPost] = useState(initialRoute?.page === 'post' ? initialRoute : null);
    // Route to return to after logging in from a shared link.
    const returnRouteRef = useRef(null);
    // Logged-out visitor tapped Post — continue to it after logging in.
    const postAfterLoginRef = useRef(false);
    // Last page without its own URL — where browser Back from a link lands.
    const lastPlainPageRef = useRef("feed");
    const [userReports, setUserReports] = useState([]);
    const [scrollToVideoId, setScrollToVideoId] = useState(null);
    const [groupInviteCode, setGroupInviteCode] = useState(null);
    const [selectedFolderType, setSelectedFolderType] = useState(null);
    const [selectedSubfolder, setSelectedSubfolder] = useState(null);
    const [privateFolderInviteCode, setPrivateFolderInviteCode] = useState(null);
    const [selectedAgencyTalent, setSelectedAgencyTalent] = useState(null);
    const [messageTargetUserId, setMessageTargetUserId] = useState(null);
    const { user, loading } = useAuth();
    const [timerActive, setTimerActive] = useState(true);

    const openRoute = useCallback((route) => {
        if (route.page === 'profile') {
            setSelectedProfile(route.username);
            setSelectedSubfolder(null);
        } else {
            setSharedPost({ postType: route.postType, postId: route.postId });
        }
        setCurrentPage(ROUTE_PAGES[route.page]);
    }, []);

    // Send a logged-out visitor to login, then back to the link they were on.
    const requireLogin = useCallback(() => {
        returnRouteRef.current = parseRoutePath(window.location.pathname);
        setCurrentPage("auth");
    }, []);

    // Address bar follows the profile / post being viewed; leaving them goes
    // back to "/". Other special paths (/admin, /agency-invite) are untouched.
    const routePath =
        currentPage === 'userProfile' && selectedProfile ? profilePath(selectedProfile)
        : currentPage === 'mainProfile' && user ? profilePath(user.username)
        : currentPage === 'sharedPost' && sharedPost ? postPath(sharedPost.postType, sharedPost.postId)
        : null;
    useEffect(() => {
        if (!routePath) lastPlainPageRef.current = currentPage;
        const path = window.location.pathname;
        if (routePath) {
            if (path !== routePath) window.history.pushState(null, '', routePath);
        } else if (parseRoutePath(path)) {
            window.history.pushState(null, '', '/');
        }
    }, [routePath, currentPage]);

    // Browser Back/Forward, and in-app links (utils/links.js navigateTo).
    useEffect(() => {
        const onPopState = () => {
            const route = parseRoutePath(window.location.pathname);
            if (route) openRoute(route);
            else setCurrentPage(lastPlainPageRef.current);
        };
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, [openRoute]);

    // Check URL for group invite links and private folder invite links on mount
    useEffect(() => {
        const checkInviteLink = () => {
            const path = window.location.pathname;

            const groupMatch = path.match(/^\/group\/join\/([^/]+)$/);
            const privateFolderMatch = path.match(/^\/private-folder\/join\/([^/]+)$/);

            if (groupMatch) {
                const inviteCode = groupMatch[1];
                setGroupInviteCode(inviteCode);
                // Store in localStorage so it persists through login
                localStorage.setItem('pendingGroupInvite', inviteCode);
                setCurrentPage("messages");
                // Clean URL without reloading
                window.history.replaceState({}, '', '/');
            } else if (privateFolderMatch) {
                const inviteCode = privateFolderMatch[1];
                setPrivateFolderInviteCode(inviteCode);
                localStorage.setItem('pendingPrivateFolderInvite', inviteCode);
                setCurrentPage("privateFolderJoin");
                window.history.replaceState({}, '', '/');
            } else if (path === '/admin') {
                // Show admin login page or admin analytics depending on auth
                if (user && ['admin', 'superadmin'].includes(user.account_type)) {
                    setCurrentPage('admin');
                } else {
                    setCurrentPage('adminLogin');
                }
            } else if (path === '/agency-invite') {
                // Landing page for email-based agency-talent invitations.
                // Persist the token so login/signup can bounce back to it.
                const params = new URLSearchParams(window.location.search);
                const token = params.get('token');
                if (token) localStorage.setItem('pendingAgencyInviteToken', token);
                setCurrentPage('agencyInviteAccept');
                window.history.replaceState({}, '', '/agency-invite');
            } else {
                const pendingGroupInvite = localStorage.getItem('pendingGroupInvite');
                const pendingPrivateFolderInvite = localStorage.getItem('pendingPrivateFolderInvite');

                if (pendingGroupInvite && user) {
                    setGroupInviteCode(pendingGroupInvite);
                    localStorage.removeItem('pendingGroupInvite');
                    setCurrentPage("messages");
                } else if (pendingPrivateFolderInvite && user) {
                    setPrivateFolderInviteCode(pendingPrivateFolderInvite);
                    localStorage.removeItem('pendingPrivateFolderInvite');
                    setCurrentPage("privateFolderJoin");
                }
            }
        };
        checkInviteLink();
    }, [user]);

    // Reset to feed page when user logs in — but NOT on subsequent in-place
    // updates to the same user (e.g. `updateBio` swapping the user object).
    // We track the previous user id and only bounce to feed when it goes from
    // null/other → this id, which is what a real login looks like.
    useEffect(() => {
        if (loading) return;
        const currentId = user?.id ?? null;
        const previousId = prevUserIdRef.current;
        prevUserIdRef.current = currentId;
        const firstSettle = !authSettledRef.current;
        authSettledRef.current = true;
        if (!currentId) return;
        if (currentId === previousId) return; // same user, in-place refresh
        if (groupInviteCode || privateFolderInviteCode) return;
        // Respect the /admin URL — don't clobber it with the feed.
        if (window.location.pathname === '/admin') return;
        // Landed on a shareable link with an existing session — stay on it.
        if (firstSettle && initialRoute) return;
        // Logged in after tapping Post — continue to it; logged in from a
        // shared link — go back to it; otherwise start at the feed.
        const postAfterLogin = postAfterLoginRef.current;
        const returnRoute = returnRouteRef.current;
        postAfterLoginRef.current = false;
        returnRouteRef.current = null;
        if (returnRoute && !postAfterLogin) openRoute(returnRoute);
        else setCurrentPage(postAfterLogin ? postButtonPage(user) : "feed");
    }, [user, loading, groupInviteCode, privateFolderInviteCode, initialRoute, openRoute]);

    // Guard admin-only page
    useEffect(() => {
        if (loading) return;
        if (currentPage !== 'admin') return;

        if (!user) {
            setCurrentPage('auth');
            return;
        }

        if (!['admin', 'superadmin'].includes(user.account_type)) {
            setCurrentPage('feed');
        }
    }, [currentPage, user, loading]);

    useEffect(() => {
        const timer = setTimeout(() => {
        setTimerActive(false); // Disable the timer after 3 seconds
        }, 3000);

        return () => clearTimeout(timer);
    }, []);

    const shouldShowLoading = loading || timerActive;

    // Show loading state while checking authentication or timer is active
    if (shouldShowLoading) {
        return (
            <div style={{
                minHeight: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '18px',
                background: '#252525',
                maxWidth: '390px',
            }}>
                <img 
                src={PreHomeAnimated}
                className="prehome-logo" 
                style={{ width: '390px', height: 'auto'}}
                />
            </div>
        );
    }

    // Navigation handler for bottom nav
    const handleNavigation = (key) => {
        if (key === "messages") {
            if (!user) {
                setCurrentPage("auth");
            } else {
                setCurrentPage("messages");
            }
        } else if (key === "profile") {
            if (!user) {
                setCurrentPage("auth");
            } else {
                setCurrentPage("mainProfile");
            }
        } else if (key === "post") {
            if (!user) {
                postAfterLoginRef.current = true;
                setCurrentPage("auth");
            } else {
                setCurrentPage(postButtonPage(user));
            }
        } else if (key === "notifications") {
            if (!user) {
                setCurrentPage("auth");
            } else {
                setCurrentPage("notifications");
            }
        } else if (key === "search") {
            setCurrentPage("search");
        } else if (key === "feed") {
            setCurrentPage("feed");
        }
    };

    // Handle profile click from feed. Public profiles open logged out too;
    // actions on them prompt a login.
    const handleProfileClick = (username) => {
        setSelectedProfile(username);
        setSelectedSubfolder(null);
        setCurrentPage("userProfile");
    };

    // Handle agency talent management click (for agency accounts)
    const handleAgencyTalentClick = (talentId, talentUsername) => {
        setSelectedAgencyTalent({ id: talentId, username: talentUsername });
        setCurrentPage("agencyTalentManager");
    };

    // Handle folder click from feed
    const handleFolderClick = (folderInfo) => {
        // Navigate to the user's profile first, then to the specific folder
        setSelectedProfile(folderInfo.user);
        
        // Set folder info for both regular folders and subfolders
        setSelectedSubfolder({
            id: folderInfo.id,
            name: folderInfo.name,
            user: folderInfo.user,
            fromFeed: true  // Flag to indicate this came from a feed click
        });
        
        setCurrentPage("userProfile");
    };

    // Handle report submission
    const handleReportSubmit = (report) => {
        setUserReports(prev => [report, ...prev]);
    };

    // Handle message from profile
    const handleMessageFromProfile = (userId) => {
        if (!user) {
            requireLogin();
            return;
        }
        setMessageTargetUserId(userId);
        setCurrentPage("messages");
    };

    // Handle folder navigation (public/private)
    const handleNavigateToFolder = (folderType) => {
        setSelectedFolderType(folderType);
        setCurrentPage("folderPage");
    };

    // Handle subfolder navigation
    const handleNavigateToSubfolder = (subfolder, folderType) => {
        setSelectedSubfolder(subfolder);
        setSelectedFolderType(folderType);
        setCurrentPage("subfolderPage");
    };

    // Show auth page if not logged in
    if (currentPage === "auth") {
        // Back without logging in returns to the shared link that sent them here.
        const leaveAuth = (page) => {
            postAfterLoginRef.current = false;
            const returnRoute = returnRouteRef.current;
            returnRouteRef.current = null;
            if (!page && returnRoute) openRoute(returnRoute);
            else setCurrentPage(page || "feed");
        };
        return <Auth onNavigate={leaveAuth} />;
    }

    if (currentPage === 'adminLogin') {
        return (
            <AdminAuth 
                onBack={() => { setCurrentPage('feed'); window.history.replaceState({}, '', '/'); }}
                onLoggedIn={() => { setCurrentPage('admin'); }}
            />
        );
    }

    // Menu navigation handler
    const handleMenuNavigation = (page) => {
        setCurrentPage(page);
    };

    // Show notifications page
    if (currentPage === "notifications") {
        return (
            <Notifications
                onNavigate={handleNavigation}
                onBack={() => setCurrentPage("feed")}
                currentUser={user}
            />
        );
    }

    // Show search page
    if (currentPage === "search") {
        return (
            <Search
                onNavigate={handleNavigation}
                onProfileClick={handleProfileClick}
                currentUser={user}
            />
        );
    }

    // Post opened from a shareable link
    if (currentPage === "sharedPost" && sharedPost) {
        return (
            <SharedPost
                key={`${sharedPost.postType}-${sharedPost.postId}`}
                postType={sharedPost.postType}
                postId={sharedPost.postId}
                currentUser={user}
                onBack={() => setCurrentPage(lastPlainPageRef.current)}
                onNavigate={handleNavigation}
                onRequireLogin={requireLogin}
            />
        );
    }

    // Your own username (e.g. from a link) opens your editable profile.
    const viewingOwnProfile = currentPage === "userProfile" && !!user && selectedProfile === user.username;

    // Show user profile
    if (currentPage === "userProfile" && !viewingOwnProfile) {
        return (
            <UserProfile
                username={selectedProfile}
                onBack={() => {
                    setSelectedProfile(null);
                    setSelectedSubfolder(null);
                    setCurrentPage("feed");
                }}
                onNavigate={handleNavigation}
                onReportSubmit={handleReportSubmit}
                onMessage={handleMessageFromProfile}
                currentUser={user}
                initialSubfolder={selectedSubfolder}
                onProfileClick={handleProfileClick}
            />
        );
    }

    // Show main profile
    if (currentPage === "mainProfile" || viewingOwnProfile) {
        return (
            <MainProfile
                onBack={() => setCurrentPage("feed")}
                onNavigate={handleNavigation}
                onNavigateToSettings={() => setCurrentPage("settings")}
                onNavigateToBio={() => setCurrentPage("bioEdit")}
                onMenuNavigate={handleMenuNavigation}
                onProfileClick={handleProfileClick}
                onAgencyTalentClick={handleAgencyTalentClick}
                initialSubfolder={viewingOwnProfile ? selectedSubfolder : null}
            />
        );
    }

    // Show agency talent manager (for agency accounts managing their talents)
    if (currentPage === "agencyTalentManager" && selectedAgencyTalent) {
        return (
            <AgencyTalentManager
                talentId={selectedAgencyTalent.id}
                talentUsername={selectedAgencyTalent.username}
                onBack={() => setCurrentPage("mainProfile")}
                onNavigate={handleNavigation}
            />
        );
    }

    if (currentPage === "bioEdit") {
        return (
            <BioEdit
                onNavigateToMainProfile={() => setCurrentPage("mainProfile")}
                onNavigate={handleNavigation}
            />
        );
    }

    if (currentPage === "agencyInviteAccept") {
        return (
            <AgencyInviteAccept
                onDone={() => {
                    localStorage.removeItem('pendingAgencyInviteToken');
                    setCurrentPage(user ? 'feed' : 'auth');
                }}
                onNavigateToAuth={() => setCurrentPage('auth')}
            />
        );
    }

    // Show main app if logged in
    if (currentPage === "admin") {
        if (!user || !['admin', 'superadmin'].includes(user.account_type)) {
            return <Feed 
                onNavigateToSettings={() => setCurrentPage("settings")} 
                onNavigate={handleNavigation}
                onMenuNavigate={handleMenuNavigation}
                onProfileClick={handleProfileClick}
            />;
        }
        return <AdminAnalytics
            onNavigateToSettings={() => setCurrentPage("settings")}
            onViewVideo={(videoId) => {
                setScrollToVideoId(videoId);
                setCurrentPage("feed");
            }}
        />;
    }

    if (currentPage === "settings") {
        if (!user) {
                setCurrentPage("auth");
            }
        return (
            <Settings 
                onNavigate={handleNavigation}
                onNavigateToBio={() => setCurrentPage("bioEdit")}
                onNavigateToMainProfile={() => setCurrentPage("mainProfile")} 
                onNavigateToAdmin={() => setCurrentPage("admin")}
            />
        );
    }

    if (currentPage === "messages") {
        return (
            <Messages
                onNavigateToFeed={() => setCurrentPage("feed")}
                onNavigate={handleNavigation}
                inviteCode={groupInviteCode}
                onClearInviteCode={() => {
                    setGroupInviteCode(null);
                    localStorage.removeItem('pendingGroupInvite');
                }}
                messageTargetUserId={messageTargetUserId}
                onClearMessageTarget={() => setMessageTargetUserId(null)}
            />
        );
    }

    if (currentPage === "privateFolderJoin") {
        if (!user) {
            if (privateFolderInviteCode) {
                localStorage.setItem('pendingPrivateFolderInvite', privateFolderInviteCode);
            }
            return <Auth onNavigate={() => setCurrentPage("feed")} />;
        }
        return (
            <PrivateFolderJoin
                inviteCode={privateFolderInviteCode}
                onBack={() => setCurrentPage("feed")}
                onClearInviteCode={() => {
                    setPrivateFolderInviteCode(null);
                    localStorage.removeItem('pendingPrivateFolderInvite');
                }}
            />
        );
    }

    if (currentPage === "profileVisibility") {
        return (
            <ProfileVisibility
                onNavigateToMainProfile={() => setCurrentPage("mainProfile")}
                onNavigate={handleNavigation}
                onNavigateToFolder={handleNavigateToFolder}
            />
        );
    }

    if (currentPage === "folderPage") {
        return (
            <FolderPage
                folderType={selectedFolderType}
                onNavigate={handleNavigation}
                onBack={() => setCurrentPage("profileVisibility")}
                onNavigateToSubfolder={(subfolder) => handleNavigateToSubfolder(subfolder, selectedFolderType)}
            />
        );
    }

    if (currentPage === "subfolderPage") {
        return (
            <SubfolderPage
                subfolder={selectedSubfolder}
                folderType={selectedFolderType}
                onNavigate={handleNavigation}
                onBack={() => {
                    setSelectedSubfolder(null);
                    setCurrentPage("folderPage");
                }}
            />
        );
    }

    if (currentPage === "feedPreferences") {
        return <FeedPreferences onNavigateToMainProfile={() => setCurrentPage("mainProfile")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "subscription" || currentPage === "subscribeToPost") {
        return (
            <Subscription
                onNavigateToMainProfile={() => setCurrentPage("mainProfile")}
                onNavigate={handleNavigation}
                postingHint={currentPage === "subscribeToPost"}
            />
        );
    }

    if (currentPage === "switchAccount") {
        return <SwitchAccount onNavigateToMainProfile={() => setCurrentPage("mainProfile")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "referralEarnings") {
        return <ReferralEarnings onNavigateToMainProfile={() => setCurrentPage("mainProfile")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "inviteTalent") {
        return (
            <InviteTalent
                onBack={() => setCurrentPage("mainProfile")}
            />
        );
    }

    if (currentPage === "joinAgencyTalent") {
        return (
            <JoinAgencyTalent
                onBack={() => setCurrentPage("mainProfile")}
            />
        );
    }

    if (currentPage === "support") {
        return (
            <Support 
                onNavigateToMainProfile={() => setCurrentPage("mainProfile")} 
                onNavigate={handleNavigation}
            />
        );
    }

    if (currentPage === "favorites") {
        return (
            <Favorites
                onNavigateBack={() => setCurrentPage("mainProfile")}
                onNavigate={handleNavigation}
                onVideoSelect={(videoId) => {
                    setScrollToVideoId(videoId);
                    setCurrentPage("feed");
                }}
                onProfileClick={handleProfileClick}
            />
        );
    }

    if (currentPage === "post") {
        return <Post onNavigate={handleNavigation} />;
    }

    return (
        <Feed 
            onNavigateToSettings={() => setCurrentPage("settings")} 
            onNavigate={handleNavigation}
            onMenuNavigate={handleMenuNavigation}
            onProfileClick={handleProfileClick}
            onFolderClick={handleFolderClick}
            scrollToVideoId={scrollToVideoId}
            onScrollToVideoComplete={() => setScrollToVideoId(null)}
        />
    );
}

/**
 * Reads ?verified=1 / ?verify_error=<reason> from the URL on mount, shows a
 * themed notice, and cleans the params. Sits alongside AppContent so it
 * renders regardless of which page the router lands on.
 */
function VerifyLinkNotice() {
    const [notice, setNotice] = useState(null); // { kind: 'ok'|'err', title, message }

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.has('verified')) {
            setNotice({
                kind: 'ok',
                title: 'Email verified',
                message: 'You are now logged in.',
            });
        } else if (params.has('verify_error')) {
            const map = {
                missing_token: 'The verification link is missing its token.',
                invalid_token: 'This verification link is not valid.',
                expired: 'This verification link has expired. Please request a new one.',
                no_token_pending: 'No pending verification. Try logging in or requesting a new link.',
            };
            setNotice({
                kind: 'err',
                title: 'Verification failed',
                message: map[params.get('verify_error')] || 'Verification failed.',
            });
        }
        if (params.has('verified') || params.has('verify_error')) {
            window.history.replaceState({}, '', window.location.pathname + window.location.hash || '/');
        }
    }, []);

    return (
        <NoticeDialog
            open={!!notice}
            kind={notice?.kind}
            title={notice?.title}
            message={notice?.message}
            onClose={() => setNotice(null)}
        />
    );
}

// [TESTING ONLY] Persistent banner shown while an admin is impersonating another role.
// Remove this component and its usage below once client testing is done.
function ImpersonationBanner() {
    const { impersonationOriginalRole, endImpersonation, user } = useAuth();
    // Shift page content down so the banner doesn't cover the header
    useEffect(() => {
        if (impersonationOriginalRole && user) {
            document.body.style.paddingTop = '32px';
            return () => { document.body.style.paddingTop = ''; };
        }
    }, [impersonationOriginalRole, user]);

    if (!impersonationOriginalRole || !user) return null;
    return (
        <div style={{
            position: 'fixed',
            top: 0, left: 0, right: 0,
            height: '32px',
            zIndex: 9999,
            background: 'linear-gradient(90deg, #b58900, #d0a020)',
            color: '#000',
            padding: '0 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '10px',
            fontSize: '12px',
            fontWeight: 600,
            boxShadow: '0 1px 4px rgba(0,0,0,0.25)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
        }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                [TESTING] Viewing as <strong>{user.account_type}</strong>
            </span>
            <button
                onClick={async () => { await endImpersonation(); window.location.reload(); }}
                style={{
                    padding: '3px 10px',
                    background: '#000',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '4px',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    flexShrink: 0,
                }}
            >
                Return to admin
            </button>
        </div>
    );
}

export default function App() {
    return (
        <AuthProvider>
            <ImpersonationBanner />
            <AppContent />
            <VerifyLinkNotice />
            <PaymentReturnNotice />
            <MessageToast />
        </AuthProvider>
    );
}
