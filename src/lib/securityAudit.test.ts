import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateIdentity, toHex } from '@fips/core'
import { finalizeEvent, generateSecretKey } from 'nostr-tools'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import worker, { SECURITY_HEADERS } from '../../scripts/https-static-assets-worker.mjs'
import { MAX_BINDING_AGE_MS, readMeetingPresence } from './meetingPresence'
import { sanitizeProfile } from './profile'
import { CallForwarder } from '@iris/calls/forwarder'
import {
  FLAG_ENCRYPTED,
  FLAG_KEYFRAME,
  TRACK_AUDIO,
  TRACK_VIDEO_HIGH,
  computeRoomTag,
  encodeCallV4,
  senderTagFromPeer,
} from '@iris/calls/protocolV4'
import { OriginCommitVerifier, sealCallV4Frame } from '@iris/calls/crypto'
import { MAX_ROOM_PEERS, MeetingTransport, canonicalPeer, type MeetingEndpoint } from './meetingTransport'
import { encodeCallMedia } from '@iris/calls/protocolV3'
import { autoLogin, identity } from './identity'
import { decryptFromPeer, encryptForPeer } from './encryption'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  identity.set(null)
})

describe('iris-meet security audit regressions', () => {
  it('H3: Cloudflare Worker redirects HTTP with HSTS and attaches strict CSP and security headers', async () => {
    const redirectRes = await worker.fetch(new Request('http://meet.iris.to/'), {
      ASSETS: { fetch: vi.fn() },
    })
    expect(redirectRes.status).toBe(308)
    expect(redirectRes.headers.get('location')).toBe('https://meet.iris.to/')
    expect(redirectRes.headers.get('strict-transport-security')).toContain('max-age=31536000')

    const assetRes = await worker.fetch(new Request('https://meet.iris.to/', {
      headers: { 'x-forwarded-proto': 'https' },
    }), {
      ASSETS: {
        fetch: async () => new Response('<html></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
      },
    })
    expect(assetRes.status).toBe(200)
    for (const [header, value] of Object.entries(SECURITY_HEADERS)) {
      expect(assetRes.headers.get(header)).toBe(value)
    }
    const csp = assetRes.headers.get('content-security-policy')!
    expect(csp).toContain("frame-src 'self' https://login.iris.to")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("'wasm-unsafe-eval'")
    expect(csp).not.toContain("'unsafe-eval'")
  })

  it('M1: Nostr runtime never signs NIP-42 AUTH with user identity on meeting/public relays', () => {
    const nostrPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'nostr.ts')
    const source = readFileSync(nostrPath, 'utf8')
    expect(source).not.toContain('signAuthEvent')
  })

  it('M2: readMeetingPresence rejects stale replayed bindings older than MAX_BINDING_AGE_MS and malformed shapes', () => {
    const room = 'ab'.repeat(32)
    const peer = `02${'11'.repeat(32)}`
    const key = generateSecretKey()
    const now = Date.now()
    const staleAt = now - MAX_BINDING_AGE_MS - 120_000
    const staleBinding = finalizeEvent({
      kind: 25051,
      created_at: Math.floor(staleAt / 1000),
      tags: [['r', room]],
      content: JSON.stringify({ v: 1, peer, name: 'Alice', issuedAt: staleAt }),
    }, key)
    expect(readMeetingPresence(staleBinding, room, now, 0)).toBeNull()
    expect(readMeetingPresence({ ...staleBinding, tags: 'not-an-array' }, room, now, 0)).toBeNull()
    expect(readMeetingPresence({ ...staleBinding, content: null }, room, now, 0)).toBeNull()
  })

  it('M5: sanitizeProfile blocks unsafe avatar URL schemes, rejects non-objects, and bounds field lengths', () => {
    const pk = 'aa'.repeat(32)
    expect(sanitizeProfile(pk, null)).toBeNull()
    expect(sanitizeProfile(pk, ['not', 'an', 'object'])).toBeNull()
    expect(sanitizeProfile(pk, 'primitive')).toBeNull()

    const bad = sanitizeProfile(pk, {
      name: 'A'.repeat(500),
      picture: 'javascript:alert(1)',
      extraEvilField: 'drop-me',
    })
    expect(bad?.name?.length).toBe(256)
    expect(bad?.picture).toBeUndefined()
    expect((bad as any)?.extraEvilField).toBeUndefined()

    expect(sanitizeProfile(pk, { picture: 'data:image/svg+xml,<svg/>' })?.picture).toBeUndefined()
    expect(sanitizeProfile(pk, { picture: 'http://tracker.invalid/a.png' })?.picture).toBeUndefined()
    expect(sanitizeProfile(pk, { picture: 'https://cdn.example/avatar.png' })?.picture).toBe('https://cdn.example/avatar.png')
  })

  it('M4: encryptForPeer and decryptFromPeer require NIP-44 and never fall back to legacy NIP-04', async () => {
    const nip04Encrypt = vi.fn(async () => 'legacy-ciphertext')
    vi.stubGlobal('window', { nostr: { nip04: { encrypt: nip04Encrypt, decrypt: vi.fn() } } })
    identity.set({
      pubkey: 'aa'.repeat(32),
      signer: { method: 'nip07', getPublicKey: async () => 'aa'.repeat(32), signEvent: async e => e as any },
      displayName: 'Test',
      isNip07: true,
      canCopySecretKey: false,
    })
    await expect(encryptForPeer({ secret: 1 }, 'bb'.repeat(32))).rejects.toThrow(/NIP-44/)
    await expect(decryptFromPeer('ct', 'bb'.repeat(32))).rejects.toThrow(/NIP-44/)
    expect(nip04Encrypt).not.toHaveBeenCalled()
  })

  it('L1: autoLogin recovers gracefully from corrupt localStorage secret instead of hanging startup', async () => {
    const store = new Map<string, string>([['iris-meet-identity', 'corrupted-not-hex']])
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
      removeItem: (k: string) => { store.delete(k) },
    })
    expect(await autoLogin()).toBe(false)
    expect(store.has('iris-meet-identity')).toBe(false)
  })

  it('H2 & M3: CallForwarder blocks unencrypted frames, depth-2 senderTag spoofing, and NACK amplification bursts', async () => {
    const roomTag = computeRoomTag('cd'.repeat(16))
    const alicePeer = `02${'11'.repeat(32)}`
    const malloryPeer = `02${'22'.repeat(32)}`
    const bobPeer = `02${'33'.repeat(32)}`
    const aliceTag = senderTagFromPeer(alicePeer)

    const sent: Array<{ dst: string; payload: Uint8Array }> = []
    const fwd = new CallForwarder({
      roomTag,
      sendDatagram: async (dst, payload) => { sent.push({ dst, payload }) },
    })
    fwd.setSubscriptions(bobPeer, [{ senderTag: aliceTag, tracks: [TRACK_VIDEO_HIGH] }])

    // 1. Unencrypted IC04 frame MUST be rejected by forwarder.
    const unencrypted = encodeCallV4({
      roomTag, senderTag: aliceTag, trackId: TRACK_VIDEO_HIGH,
      flags: FLAG_KEYFRAME, keyEpoch: 1, seq: 1, timestampUs: 1000,
      payload: new Uint8Array(200),
    })[0]
    expect(await fwd.ingestDatagram(alicePeer, unencrypted, 100)).toBe(0)
    expect(sent).toHaveLength(0)

    // 2. Mallory spoofing Alice's senderTag MUST be rejected (no cache poisoning, no fanout!).
    const spoofed = encodeCallV4({
      roomTag, senderTag: aliceTag, trackId: TRACK_VIDEO_HIGH,
      flags: FLAG_KEYFRAME | FLAG_ENCRYPTED, keyEpoch: 1, seq: 2, timestampUs: 2000,
      payload: new Uint8Array(200),
    })[0]
    expect(await fwd.ingestDatagram(malloryPeer, spoofed, 110)).toBe(0)
    expect(sent).toHaveLength(0)
    expect(fwd.stats().cachePackets).toBe(0)

    // 3. Real Alice frame caches properly; NACK flooding is capped at 128 packets/sec per subscriber.
    const bigFrame = encodeCallV4({
      roomTag, senderTag: aliceTag, trackId: TRACK_VIDEO_HIGH,
      flags: FLAG_KEYFRAME | FLAG_ENCRYPTED, keyEpoch: 1, seq: 3, timestampUs: 3000,
      payload: new Uint8Array(50_000), // 46 fragments
    })
    for (const pkt of bigFrame) await fwd.ingestDatagram(alicePeer, pkt, 200)
    sent.length = 0
    let totalRepaired = 0
    for (let burst = 0; burst < 10; burst++) {
      totalRepaired += await fwd.handleNack(bobPeer, {
        senderTag: aliceTag,
        trackId: TRACK_VIDEO_HIGH,
        seq: 3,
        missing: Array.from({ length: 46 }, (_, i) => i),
      }, 210 + burst)
    }
    expect(totalRepaired).toBe(128)
  })

  it('H1, H2, M3: MeetingTransport enforces room peer cap, senderTag collision guard, v4 anti-downgrade, and control rate limits', async () => {
    vi.useFakeTimers()
    const room = 'ef'.repeat(16)
    const aliceId = await generateIdentity()
    const bobId = await generateIdentity()
    const malloryId = await generateIdentity()
    const alicePeer = canonicalPeer(toHex(aliceId.publicKey))
    const bobPeer = canonicalPeer(toHex(bobId.publicKey))
    const malloryPeer = canonicalPeer(toHex(malloryId.publicKey))

    let deliverToAlice!: (pkt: { src: string; peerId: string; payload: Uint8Array }) => void
    const aliceOut: Array<{ dst: string; payload: Uint8Array }> = []
    const aliceKeyframes: Array<number | undefined> = []
    const aliceMedia: any[] = []
    const aliceChat: any[] = []
    const endpoint: MeetingEndpoint = {
      registerService(_port, handler) { deliverToAlice = handler; return () => {} },
      async sendDatagram({ dst, payload }) { aliceOut.push({ dst, payload }) },
    }
    const alice = new MeetingTransport(endpoint, room, {
      keyframe: t => aliceKeyframes.push(t),
      media: (_p, f) => aliceMedia.push(f),
      message: (_p, m) => aliceChat.push(m),
    }, { identity: aliceId })

    try {
      expect(alice.addPeer(bobPeer)).toBe(true)
      expect(alice.addPeer(malloryPeer)).toBe(true)

      // 1. senderTag collision hijack attempt: same first 4 bytes as Bob must be refused!
      const collidingPeer = `${bobPeer.slice(0, 10)}${'ff'.repeat(28)}`
      expect(collidingPeer).not.toBe(bobPeer)
      expect(alice.addPeer(collidingPeer)).toBe(false)
      expect(alice.hasPeer(collidingPeer)).toBe(false)

      // 2. Unadmitted peer is strictly rejected (no ?sfu= or dedicated bypass).
      const outsider = `02${'99'.repeat(32)}`
      expect(alice.hasPeer(outsider)).toBe(false)
      deliverToAlice({
        src: outsider,
        peerId: outsider.slice(2),
        payload: new TextEncoder().encode(JSON.stringify({ v: 1, room, type: 'chat', id: 'x', text: 'hi', timestamp: Date.now() })),
      })
      expect(aliceChat).toHaveLength(0)

      // 3. Negotiate v4 with Bob, then verify legacy IC03 downgrade injection is rejected!
      deliverToAlice({
        src: bobPeer,
        peerId: bobPeer.slice(2),
        payload: new TextEncoder().encode(JSON.stringify({
          v: 1, room, type: 'hello', v4: true,
          state: { audioEnabled: true, videoEnabled: true, screenSharing: false },
          cap: { direct: true, uplinkKbps: Infinity, maxFanout: 999999, mobile: false, background: false },
        })),
      })
      const legacyAudio = encodeCallMedia(room, { kind: 1, key: true, seq: 1, timestamp: 1000, bytes: new Uint8Array(20).fill(5) })[0]
      deliverToAlice({ src: bobPeer, peerId: bobPeer.slice(2), payload: legacyAudio })
      expect(aliceMedia).toHaveLength(0)

      // 4. Rate limit key_req (ECDH DoS): 20 rapid key_req packets produce at most 1 sender_key reply!
      aliceOut.length = 0
      const keyReq = new TextEncoder().encode(JSON.stringify({ v: 1, room, type: 'key_req', epoch: 1 }))
      for (let i = 0; i < 20; i++) {
        deliverToAlice({ src: malloryPeer, peerId: malloryPeer.slice(2), payload: keyReq })
      }
      const keyReplies = aliceOut.filter(o => o.dst === malloryPeer && new TextDecoder().decode(o.payload).includes('"sender_key"'))
      expect(keyReplies).toHaveLength(1)

      // 5. Rate limit keyframe_v4 storms: 10 rapid requests produce 1 callback.
      aliceKeyframes.length = 0
      const kfReq = new TextEncoder().encode(JSON.stringify({
        v: 1, room, type: 'keyframe_v4', senderTag: senderTagFromPeer(alicePeer), trackId: TRACK_VIDEO_HIGH,
      }))
      for (let i = 0; i < 10; i++) {
        deliverToAlice({ src: malloryPeer, peerId: malloryPeer.slice(2), payload: kfReq })
      }
      expect(aliceKeyframes).toHaveLength(1)

      // 6. Rate limit chat floods (>20 msgs / 5s dropped).
      aliceChat.length = 0
      for (let i = 0; i < 30; i++) {
        const chatPkt = new TextEncoder().encode(JSON.stringify({
          v: 1, room, type: 'chat', id: `m-${i}`, text: 'spam', timestamp: Date.now(),
        }))
        deliverToAlice({ src: malloryPeer, peerId: malloryPeer.slice(2), payload: chatPkt })
      }
      expect(aliceChat).toHaveLength(20)

      // 7. Malicious Mallory trying to forge IC04 frames with Bob's senderTag cannot poison Alice's route or receiver.
      const roomTag = computeRoomTag(room)
      const forged = encodeCallV4({
        roomTag,
        senderTag: senderTagFromPeer(bobPeer),
        trackId: TRACK_AUDIO,
        flags: FLAG_ENCRYPTED,
        keyEpoch: 1,
        seq: 99,
        timestampUs: 1000,
        payload: sealCallV4Frame(new Uint8Array(32).fill(7), {
          roomTag, senderTag: senderTagFromPeer(bobPeer), trackId: TRACK_AUDIO, flags: FLAG_ENCRYPTED, keyEpoch: 1, seq: 99, timestampUs: 1000,
        }, new Uint8Array(20)),
      })[0]
      deliverToAlice({ src: malloryPeer, peerId: malloryPeer.slice(2), payload: forged })
      expect(aliceMedia).toHaveLength(0)

      // 8. OriginCommitVerifier rejects malformed commit schemas safely without throwing.
      const verifier = new OriginCommitVerifier(roomTag)
      expect(verifier.verifyCommit(null as any).ok).toBe(false)
      expect(verifier.verifyCommit({ senderTag: 1, entries: [{ trackId: 99 as any, keyEpoch: 1, seq: 0, hashHex: 'bad' }], sigHex: '00' }).ok).toBe(false)

      // 9. Enforce MAX_ROOM_PEERS cap cleanly.
      let added = 2 // Bob + Mallory
      for (let i = 0; i < MAX_ROOM_PEERS + 10; i++) {
        const prefix = (i + 0x1000).toString(16).padStart(8, '0')
        const candidate = `02${prefix}${'aa'.repeat(28)}`
        if (alice.addPeer(candidate)) added++
      }
      expect(added).toBe(MAX_ROOM_PEERS)
      expect(alice.peerIds()).toHaveLength(MAX_ROOM_PEERS)
    } finally {
      await alice.close()
    }
  })
})
