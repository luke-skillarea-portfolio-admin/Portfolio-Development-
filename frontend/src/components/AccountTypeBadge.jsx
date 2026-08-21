import { Star, Handshake, Users, ShieldCheck } from 'lucide-react';
import '../styles/AccountTypeBadge.css';

/**
 * Small pill shown next to a user's @username to signal their account type.
 *
 * Renders nothing for `user` accounts (default; keeps the feed uncluttered) and
 * for missing/unknown types. Keep the returned value stable — feed rendering
 * relies on `null` returns being cheap.
 */
const CONFIG = {
  talent:        { label: 'Talent',        icon: Star,        variant: 'talent'  },
  agency:        { label: 'Agency',        icon: Handshake,   variant: 'agency'  },
  agency_talent: { label: 'Agency Talent', icon: Users,       variant: 'agtalent' },
  admin:         { label: 'Admin',         icon: ShieldCheck, variant: 'admin'   },
};

export default function AccountTypeBadge({ type, size = 12, compact = false }) {
  const cfg = CONFIG[type];
  if (!cfg) return null; // covers 'user', undefined, unknown values
  const Icon = cfg.icon;
  return (
    <span
      className={`accountBadge accountBadge--${cfg.variant} ${compact ? 'accountBadge--compact' : ''}`}
      title={cfg.label}
      aria-label={cfg.label}
    >
      <Icon size={size} strokeWidth={2} aria-hidden="true" />
      {!compact && <span className="accountBadge__label">{cfg.label}</span>}
    </span>
  );
}
