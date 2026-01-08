import TopBar from "../components/layout/TopBar";
import BottomNav from "../components/layout/BottomNav";
import FeedItem from "../features/posts/FeedItem";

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

export default function Feed() {
    return (
        <div
            style={{
                height: "100vh",
                display: "flex",
                flexDirection: "column",
                background: "black",
                position: "relative", // 🔑 anchor overlays
            }}
        >
            {/* top overlay */}
            <div
                style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    zIndex: 10,
                }}
            >
                <TopBar />
            </div>

            {/* scrolling feed */}
            <div
                style={{
                    flex: 1,
                    overflowY: "scroll",
                    scrollSnapType: "y mandatory",
                }}
            >
                {feedData.map((post) => (
                    <div
                        key={post.id}
                        style={{
                            height: "100%",
                            scrollSnapAlign: "start",
                        }}
                    >
                        <FeedItem post={post} />
                    </div>
                ))}
            </div>


            <BottomNav />
        </div>
    );
}