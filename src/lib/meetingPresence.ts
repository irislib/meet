import type { Event } from 'nostr-tools'
import { verifyEvent, warmupVerifier } from 'nostr-pubsub/verify'

void warmupVerifier()
import { canonicalPeer } from './meetingTransport'

export const MEETING_BINDING_KIND = 25051
export const MAX_BINDING_AGE_MS = 12 * 60 * 60 * 1000 // Reject stale bindings captured from prior days/sessions.

/** Validate the owner's signed session binding after decrypting room discovery. */
export function readMeetingPresence(value: unknown, room: string, now = Date.now(), previousIssuedAt = 0) {
  try {
    const candidate = value as Event
    if (!candidate || typeof candidate !== 'object' || typeof candidate.content !== 'string' || !Array.isArray(candidate.tags)) return null
    // Drop any library verification cache carried by an in-memory object.
    const event: Event = {
      id: candidate.id,
      pubkey: candidate.pubkey,
      sig: candidate.sig,
      kind: candidate.kind,
      created_at: candidate.created_at,
      tags: candidate.tags,
      content: candidate.content,
    }
    const nowSec = now / 1000
    const maxAgeSec = MAX_BINDING_AGE_MS / 1000
    if (
      event.kind !== MEETING_BINDING_KIND
      || event.content.length > 2048
      || typeof event.created_at !== 'number'
      || !Number.isFinite(event.created_at)
      || event.created_at > nowSec + 60
      || event.created_at < nowSec - maxAgeSec - 60
      || !event.tags.some(t => Array.isArray(t) && t[0] === 'r' && t[1] === room)
      || !verifyEvent(event)
    ) {
      return null
    }
    const data = JSON.parse(event.content)
    if (!data || typeof data !== 'object') return null
    const peer = typeof data.peer === 'string' ? canonicalPeer(data.peer) : ''
    if (
      data.v !== 1
      || !peer
      || typeof data.name !== 'string'
      || data.name.length > 256
      || !Number.isSafeInteger(data.issuedAt)
      || data.issuedAt <= previousIssuedAt
      || data.issuedAt > now + 60000
      || data.issuedAt < now - MAX_BINDING_AGE_MS
      || Math.abs(data.issuedAt / 1000 - event.created_at) > 60
    ) {
      return null
    }
    return { owner: event.pubkey, peer, address: data.peer as string, name: data.name, issuedAt: data.issuedAt as number }
  } catch { return null }
}
