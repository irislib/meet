import { DexieStore } from '@hashtree/dexie'
import { createWorkerEventStore } from '@hashtree/worker/event-store'
import { createNostrRuntime, type NostrRuntime } from 'nostr-pubsub'
import { resolveRelayPolicy } from './relayPolicy'

const relayPolicy = resolveRelayPolicy(import.meta.env.VITE_NOSTR_RELAYS)
export const DEFAULT_RELAYS = relayPolicy.meeting
export const PUBLIC_PROFILE_RELAYS = relayPolicy.publicProfiles
let runtime: NostrRuntime | undefined

/**
 * Shared Nostr runtime kept strictly anonymous (no NIP-42 user authentication)
 * so relays cannot link a user's long-term Nostr identity to meeting rooms.
 */
export function getNostrRuntime(): NostrRuntime {
  return runtime ??= createNostrRuntime({
    relays: DEFAULT_RELAYS,
    store: createWorkerEventStore(new DexieStore('iris-meet-events'), 'iris-meet-events'),
  })
}
