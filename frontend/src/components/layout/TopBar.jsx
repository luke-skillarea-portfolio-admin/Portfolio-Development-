export default function TopBar() {
    return (
        <header
            style={{
                padding: '12px',
                borderBottom: '1px solid #ddd',
                background: '#fff',
            }}
        >
            <input
                type="text"
                placeholder="Begin Search"
                style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: '8px',
                    border: '1px solid #ccc',
                }}
            />
        </header>
    )
}
