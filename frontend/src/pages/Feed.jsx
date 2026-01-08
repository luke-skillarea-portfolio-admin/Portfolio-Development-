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
                overflowY: "scroll",
                scrollSnapType: "y mandatory",
                background: "black",
            }}
        >
            {feedData.map((post) => (
                <div
                    key={post.id}
                    style={{ height: "100vh", scrollSnapAlign: "start" }}
                >
                    <FeedItem post={post} />
                </div>
            ))}
        </div>
    );
}
