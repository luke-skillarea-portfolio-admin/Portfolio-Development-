import "../../styles/MediaGrid.css";
export default function MediaGrid({ media }) {
    return (
        <div className="mediaGrid">
            {media.map(item => (
                <div key={item.id} className="mediaTile">
                    {item.type === "video" ? (
                        <video
                            src={item.src}
                            muted
                            playsInline
                        />
                    ) : (
                        <img src={item.src} alt={item.title} />
                    )}
                </div>
            ))}
        </div>
    );
}
