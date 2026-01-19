import '../../styles/Messages.css';

export default function MessageList({ messages, currentUser }) {
    const formatTime = (dateString) => {
        if (!dateString) return '';
        const date = new Date(dateString);
        const hours = date.getHours();
        const minutes = date.getMinutes();
        const ampm = hours >= 12 ? 'PM' : 'AM';
        const displayHours = hours % 12 || 12;
        return `${displayHours}:${minutes.toString().padStart(2, '0')} ${ampm}`;
    };

    if (messages.length === 0) {
        return (
            <div className="messages-empty">
                <p>No messages yet. Start the conversation!</p>
            </div>
        );
    }

    return (
        <div className="message-list">
            {messages.map((message) => {
                const isOwnMessage = message.sender_id === currentUser.id;
                return (
                    <div
                        key={message.id}
                        className={`message-item ${isOwnMessage ? 'own-message' : 'other-message'}`}
                    >
                        <div className="message-content">
                            <p className="message-text">{message.content}</p>
                            <span className="message-time">{formatTime(message.created_at)}</span>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
