import { BOTTOM_NAV_ITEMS } from '../../constants/navigation'

export default function BottomNav() {
    return (
        <nav
            style={{
                display: 'flex',
                justifyContent: 'space-around',
                padding: '12px',
                borderTop: '1px solid #ddd',
                background: '#fff',
            }}
        >
            {BOTTOM_NAV_ITEMS.map(item => (
                <button key={item.key}>{item.label}</button>
            ))}
        </nav>
    )
}
