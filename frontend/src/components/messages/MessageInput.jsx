import { useState } from 'react';
import { ArrowUp } from 'lucide-react';
import '../../styles/Messages.css';

const MAX_MESSAGE_LENGTH = 2000;

export default function MessageInput({ onSendMessage }) {
    const [content, setContent] = useState('');
    const [sending, setSending] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!content.trim() || content.length > MAX_MESSAGE_LENGTH || sending) {
            return;
        }

        setSending(true);
        try {
            await onSendMessage(content.trim());
            setContent('');
        } catch (err) {
            // Error handling is done in parent
        } finally {
            setSending(false);
        }
    };

    const canSend = content.trim().length > 0 && content.length <= MAX_MESSAGE_LENGTH && !sending;

    return (
        <form className="message-input-form" onSubmit={handleSubmit}>
            <div className="message-input-container">
                <textarea
                    className="message-input"
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Type a message..."
                    rows={1}
                    maxLength={MAX_MESSAGE_LENGTH}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSubmit(e);
                        }
                    }}
                />
                <button
                    type="submit"
                    className="message-send-button"
                    disabled={!canSend}
                    title="Send message"
                >
                    <ArrowUp size={20} />
                </button>
            </div>
        </form>
    );
}
