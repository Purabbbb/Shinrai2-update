import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { EXTERNAL_CHANNELS, NotificationDelivery, type ExternalChannel } from '../models/notificationDelivery.js';
import { Notification } from '../models/notification.js';
import { User } from '../models/index.js';

export interface ChannelMessage {
  idempotencyKey: string; channel: ExternalChannel; destination: string;
  title: string; message: string; url: string; type: string;
}
/** Adapters must honor signal and deduplicate idempotencyKey before contacting a provider. */
export interface NotificationAdapter { send(message: ChannelMessage, signal: AbortSignal): Promise<void> }
const adapters = new Map<ExternalChannel, NotificationAdapter>();
export function registerNotificationChannel(channel: ExternalChannel, adapter: NotificationAdapter) {
  adapters.set(channel, adapter); return () => { if (adapters.get(channel) === adapter) adapters.delete(channel); };
}
function contact(user: any, channel: ExternalChannel): string | null {
  const target = user?.notificationChannels?.[channel];
  if (!user?.active || !target?.enabled || !target.verifiedAt || typeof target.address !== 'string') return null;
  return (channel === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target.address) : /^\+[1-9]\d{7,14}$/.test(target.address)) ? target.address : null;
}
/** Enqueue before acknowledging the source outbox. A retry cannot create another delivery. */
export async function enqueueExternalNotification(notification: { _id: unknown; userId: unknown }) {
  if (!adapters.size) return;
  const user = await User.findById(notification.userId).select('active notificationChannels');
  for (const channel of EXTERNAL_CHANNELS) {
    if (!adapters.has(channel)) continue; const destination = contact(user, channel); if (!destination) continue;
    try { await NotificationDelivery.updateOne({ notificationId: notification._id, channel }, { $setOnInsert: { notificationId: notification._id, userId: notification.userId, channel, destination } }, { upsert: true }); }
    catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
  }
}

/** Durable lease + bounded retry; external failure never rolls back a complaint or in-app notice. */
export async function processNextExternalDelivery(now = new Date()) {
  if (!adapters.size) return false;
  const token = randomUUID();
  const job = await NotificationDelivery.findOneAndUpdate({ channel: { $in: [...adapters.keys()] }, $or: [
    { state: 'PENDING', nextAttemptAt: { $lte: now } }, { state: 'RUNNING', leaseUntil: { $lt: now } },
  ] }, { $set: { state: 'RUNNING', token, leaseUntil: new Date(+now + 30000) }, $inc: { attempts: 1 } }, { new: true, sort: { nextAttemptAt: 1, _id: 1 } }).select('+destination');
  if (!job) return false;
  const finish = (changes: Record<string, unknown>) => NotificationDelivery.updateOne({ _id: job._id, state: 'RUNNING', token }, { $set: { ...changes, token: null, leaseUntil: null } });
  if (job.attempts > 6) { await finish({ state: 'FAILED', lastError: 'Retry limit reached after an interrupted delivery. Inspect provider receipts before retrying.' }); return true; }
  try {
    const [user, notice] = await Promise.all([User.findById(job.userId).select('active notificationChannels'), Notification.findById(job.notificationId)]);
    // Opt-out, disabled accounts, and changed verified contacts cancel stale queued messages.
    if (!notice || contact(user, job.channel as ExternalChannel) !== job.destination) { await finish({ state: 'CANCELLED', lastError: 'Recipient consent or verified contact changed.' }); return true; }
    await adapters.get(job.channel as ExternalChannel)!.send({ idempotencyKey: `${job.notificationId}:${job.channel}`, channel: job.channel as ExternalChannel,
      destination: job.destination, title: notice.title, message: notice.message, type: notice.type, url: new URL(notice.path, config.origin).href }, AbortSignal.timeout(5000));
    await finish({ state: 'SENT', sentAt: new Date(), lastError: null });
  } catch {
    // Never persist provider bodies, credentials, or destination addresses in error logs.
    await finish({ state: job.attempts >= 6 ? 'FAILED' : 'PENDING', lastError: 'The notification provider did not acknowledge delivery.', nextAttemptAt: new Date(+now + Math.min(3600000, 30000 * 2 ** (job.attempts - 1))) });
  }
  return true;
}

/** Optional authenticated gateway adapter. No provider is enabled by default. */
export function configureExternalChannels() {
  for (const channel of EXTERNAL_CHANNELS) {
    const prefix = `NOTIFICATION_${channel.toUpperCase()}`; const address = process.env[`${prefix}_WEBHOOK_URL`]; const secret = process.env[`${prefix}_TOKEN`];
    if (!address && !secret) continue;
    let url: URL; try { url = new URL(address || ''); } catch { throw new Error(`${prefix}_WEBHOOK_URL must be a valid HTTPS URL.`); }
    const loopbackTest = process.env.NODE_ENV === 'test' && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
    if ((!loopbackTest && url.protocol !== 'https:') || url.username || url.password || url.hash || url.search || !secret || secret.length < 24 || /[\r\n]/.test(secret)) throw new Error(`${prefix} requires an HTTPS gateway without URL credentials/query and a token of at least 24 characters.`);
    registerNotificationChannel(channel, { async send(message, signal) {
      const response = await fetch(url, { method: 'POST', redirect: 'error', signal, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}`, 'Idempotency-Key': message.idempotencyKey }, body: JSON.stringify(message) });
      await response.body?.cancel(); if (!response.ok) throw new Error('Provider did not acknowledge the notification.');
    } });
  }
}
export function startExternalNotificationWorker() {
  let stopped = false; let timer: ReturnType<typeof setTimeout>;
  const tick = async () => { try { for (let i = 0; i < 10 && !stopped && await processNextExternalDelivery(); i++) {} } catch { console.error('External notification queue temporarily unavailable.'); }
    if (!stopped) timer = setTimeout(() => { void tick(); }, 1000); };
  void tick(); return () => { stopped = true; clearTimeout(timer); };
}
