import { useEffect, useState } from 'react';
import NoticeDialog from './NoticeDialog';
import { useAuth } from '../hooks/useAuth';
import { paymentsAPI } from '../services/api';

/**
 * Mounts once at the App root and handles Stripe's redirect back from Checkout.
 *
 * When the URL contains `?payment=success`:
 *   - Shows a "Payment successful" dialog immediately for feedback.
 *   - Polls `paymentsAPI.getSubscriptionStatus()` for up to ~15s so the
 *     DB has time to catch the `checkout.session.completed` webhook.
 *   - Refreshes the auth user so the app reads the new subscription_status.
 *   - Cleans the URL via history.replaceState so a reload doesn't retrigger.
 *
 * When the URL contains `?payment=canceled`:
 *   - Shows a "Payment canceled" dialog. No polling.
 *
 * No-op when neither param is present.
 */
export default function PaymentReturnNotice() {
    const { checkAuth } = useAuth();
    const [dialog, setDialog] = useState(null);

    useEffect(() => {
        const url = new URL(window.location.href);
        const state = url.searchParams.get('payment');
        if (!state) return;

        // Clean the URL now so a reload doesn't retrigger this flow.
        url.searchParams.delete('payment');
        window.history.replaceState({}, '', url.toString());

        if (state === 'canceled') {
            setDialog({
                kind: 'err',
                title: 'Payment canceled',
                message: 'No charge was made. You can try again anytime from the Subscription page.',
            });
            return;
        }

        if (state !== 'success') return;

        let cancelled = false;
        const start = Date.now();
        const MAX_MS = 15000;
        const INTERVAL_MS = 1500;

        const poll = async () => {
            try {
                const res = await paymentsAPI.getSubscriptionStatus();
                if (cancelled) return;
                if (res?.status === 'active' || res?.status === 'trialing') {
                    await checkAuth();
                    setDialog({
                        kind: 'ok',
                        title: 'Payment successful!',
                        message: 'Your subscription is now active. Welcome!',
                    });
                    return;
                }
            } catch { /* transient — keep polling */ }

            if (Date.now() - start < MAX_MS) {
                setTimeout(poll, INTERVAL_MS);
            } else if (!cancelled) {
                // Payment went through on Stripe but the webhook hasn't hit
                // us yet. Reassure the user rather than falsely claiming failure.
                await checkAuth();
                setDialog({
                    kind: 'ok',
                    title: 'Payment received',
                    message: 'Your payment is confirmed. It may take a minute for your subscription status to update in the app.',
                });
            }
        };
        poll();

        return () => { cancelled = true; };
    }, [checkAuth]);

    return (
        <NoticeDialog
            open={!!dialog}
            kind={dialog?.kind}
            title={dialog?.title}
            message={dialog?.message}
            onClose={() => setDialog(null)}
        />
    );
}
