// Broadcast invalidation only, never complaint content; every tab refetches through its own role checks.
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('shinrai-data-updates');
channel?.addEventListener('message', () => window.dispatchEvent(new Event('shinrai:data-changed')));
export function publishDataChange() { window.dispatchEvent(new Event('shinrai:data-changed')); channel?.postMessage('changed'); }
