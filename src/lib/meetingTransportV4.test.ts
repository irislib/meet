import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateIdentity, toHex } from '@fips/core'
import { MeetingTransport, canonicalPeer, type MeetingEndpoint, type TransportMediaFrame } from './meetingTransport'
import {
  FLAG_ENCRYPTED,
  TRACK_AUDIO,
  TRACK_VIDEO_HIGH,
  TRACK_VIDEO_LOW,
  computeRoomTag,
  encodeCallV4,
  isCallV4Bundle,
  isCallV4Packet,
  peekCallV4Header,
  senderTagFromPeer,
  type TrackId,
} from '@iris/calls/protocolV4'
import { isOriginCommitPacket, sealCallV4Frame } from '@iris/calls/crypto'

const room = 'ef'.repeat(16)

function meshNetwork() {
  const handlers = new Map<string, (packet: { src: string; peerId: string; payload: Uint8Array }) => void>()
  const wireLog: Array<{ src: string; dst: string; payload: Uint8Array }> = []
  let dropRule: ((src: string, dst: string, payload: Uint8Array) => boolean) | undefined

  const endpoint = (self: string): MeetingEndpoint => {
    const canonical = canonicalPeer(self)
    const peerId = canonical.slice(2)
    return {
      registerService(_port, handler) {
        handlers.set(peerId, handler)
        return () => { handlers.delete(peerId) }
      },
      async sendDatagram({ dst, payload }) {
        const dstCanonical = canonicalPeer(dst)
        wireLog.push({ src: canonical, dst: dstCanonical, payload })
        if (dropRule?.(canonical, dstCanonical, payload)) return
        handlers.get(dstCanonical.slice(2))?.({ src: canonical, peerId, payload })
      },
    }
  }
  return {
    endpoint,
    wireLog,
    setDropRule: (fn?: (src: string, dst: string, payload: Uint8Array) => boolean) => { dropRule = fn },
  }
}

afterEach(() => vi.useRealTimers())

describe('IC04 MeetingTransport: receiver-driven subscriptions, blind forwarding, and rekey', () => {
  it('Experiment 1 (direct): isolates throttled thumbnail viewer from HD viewer and stops HD encoder when unpinned', async () => {
    vi.useFakeTimers()
    const net = meshNetwork()
    const [aliceId, bobId, carolId] = await Promise.all([generateIdentity(), generateIdentity(), generateIdentity()])
    const alicePeer = canonicalPeer(toHex(aliceId.publicKey))
    const bobPeer = canonicalPeer(toHex(bobId.publicKey))
    const carolPeer = canonicalPeer(toHex(carolId.publicKey))

    const aliceKeyframes: Array<TrackId | undefined> = []
    const bobFrames: TransportMediaFrame[] = []
    const carolFrames: TransportMediaFrame[] = []

    const alice = new MeetingTransport(net.endpoint(alicePeer), room, {
      keyframe: trackId => aliceKeyframes.push(trackId),
    }, { identity: aliceId })
    const bob = new MeetingTransport(net.endpoint(bobPeer), room, {
      media: (_p, frame) => bobFrames.push(frame),
    }, { identity: bobId })
    const carol = new MeetingTransport(net.endpoint(carolPeer), room, {
      media: (_p, frame) => carolFrames.push(frame),
    }, { identity: carolId })

    try {
      alice.addPeer(bobPeer); alice.addPeer(carolPeer)
      bob.addPeer(alicePeer); bob.addPeer(carolPeer)
      carol.addPeer(alicePeer); carol.addPeer(bobPeer)
      alice.setState({ audioEnabled: true, videoEnabled: true, screenSharing: false })
      await vi.advanceTimersByTimeAsync(50)

      // Carol requests HD, Bob requests thumbnail (low).
      carol.setSubscriptionOverrides(new Map([[alicePeer, { audio: true, video: 'high', screen: false }]]))
      bob.setSubscriptionOverrides(new Map([[alicePeer, { audio: true, video: 'low', screen: false }]]))
      await vi.advanceTimersByTimeAsync(50)

      expect(alice.demand()).toMatchObject({ audio: true, videoLow: true, videoHigh: true })

      // Constrain Bob's link (drop 50% of video packets to Bob) while Carol stays healthy.
      let bobDrop = 0
      net.setDropRule((src, dst, payload) => src === alicePeer && dst === bobPeer && isCallV4Packet(payload) && (++bobDrop % 2 === 0))

      for (let seq = 0; seq < 15; seq++) {
        await alice.sendMedia({ kind: 2, trackId: TRACK_VIDEO_HIGH, key: seq === 0, seq, timestamp: seq * 33000, bytes: new Uint8Array(2500).fill(1) })
        await alice.sendMedia({ kind: 2, trackId: TRACK_VIDEO_LOW, key: seq === 0, seq, timestamp: seq * 66000, bytes: new Uint8Array(800).fill(2) })
      }
      await vi.advanceTimersByTimeAsync(1100)

      // Carol received all 15 HD frames and Alice's high layer stayed >= 1.2 Mbps,
      // while Alice's low layer adapted down independently for Bob!
      expect(carolFrames.filter(f => f.trackId === TRACK_VIDEO_HIGH)).toHaveLength(15)
      expect(alice.layerBitrates().high).toBeGreaterThanOrEqual(1_200_000)
      expect(alice.layerBitrates().low).toBeLessThan(260_000)

      // Carol unpins HD (switches to low) -> Alice's HD encoder demand turns OFF immediately!
      carol.setSubscriptionOverrides(new Map([[alicePeer, { audio: true, video: 'low', screen: false }]]))
      await vi.advanceTimersByTimeAsync(50)
      expect(alice.demand().videoHigh).toBe(false)
      expect(alice.demand().videoLow).toBe(true)

      // Carol re-pins HD -> Alice's HD encoder restarts AND gets an immediate keyframe request!
      aliceKeyframes.length = 0
      carol.setSubscriptionOverrides(new Map([[alicePeer, { audio: true, video: 'high', screen: false }]]))
      await vi.advanceTimersByTimeAsync(50)
      expect(alice.demand().videoHigh).toBe(true)
      expect(aliceKeyframes).toContain(TRACK_VIDEO_HIGH)
    } finally {
      await alice.close(); await bob.close(); await carol.close()
    }
  })

  it('Experiment 2 (pure-P2P participant helper): publisher uploads once to elected desktop helper, payloads stay E2EE, and rekey revokes leaving peer', async () => {
    vi.useFakeTimers()
    const net = meshNetwork()
    const ids = await Promise.all([0, 1, 2, 3, 4].map(() => generateIdentity()))
    const peers = ids.map(id => canonicalPeer(toHex(id.publicKey)))
    const [alicePeer, helperPeer, bobPeer, carolPeer, davePeer] = peers
    const received = peers.map(() => [] as TransportMediaFrame[])

    // Peer 0 = Alice (mobile publisher), Peer 1 = sole desktop helper, Peers 2..4 = mobile viewers.
    const transports = peers.map((peer, idx) => new MeetingTransport(net.endpoint(peer), room, {
      media: (_p, f) => received[idx].push(f),
    }, {
      identity: ids[idx],
      mobile: idx !== 1,
      uplinkKbps: idx === 1 ? 50_000 : 4_000,
      maxFanout: idx === 1 ? 8 : 0,
    }))
    const [alice, helper, bob, carol, dave] = transports

    try {
      for (let i = 0; i < peers.length; i++) {
        for (let j = 0; j < peers.length; j++) if (i !== j) transports[i].addPeer(peers[j])
      }
      alice.setState({ audioEnabled: true, videoEnabled: true, screenSharing: false })
      await vi.advanceTimersByTimeAsync(100)

      // All 4 viewers subscribe to Alice's HD stream; Bob/Carol/Dave pull through the participant helper!
      for (const viewer of [helper, bob, carol, dave]) {
        viewer.setSubscriptionOverrides(new Map([[alicePeer, { audio: true, video: 'high', screen: false }]]))
      }
      await vi.advanceTimersByTimeAsync(100)

      expect(alice.metrics().mode).toBe('assisted')
      expect(alice.metrics().activeHelpers[alicePeer]).toBe(helperPeer)

      // Clear wire log before sending one 3000-byte HD keyframe from Alice.
      net.wireLog.length = 0
      const secretPayload = new TextEncoder().encode('TOP_SECRET_VIDEO_FRAME_' + 'X'.repeat(2980))
      await alice.sendMedia({ kind: 2, trackId: TRACK_VIDEO_HIGH, key: true, seq: 1, timestamp: 10000, bytes: secretPayload })
      await vi.advanceTimersByTimeAsync(50)

      // Publisher uploaded the 3 fragments ONCE (only to helperPeer, NEVER directly to Bob/Carol/Dave)!
      const aliceMediaOut = net.wireLog.filter(w => w.src === alicePeer && isCallV4Packet(w.payload))
      expect(aliceMediaOut).toHaveLength(3)
      expect(aliceMediaOut.every(w => w.dst === helperPeer)).toBe(true)

      // Participant helper fanned out 3 fragments × 3 downstream leaves = 9 packets total without decrypting for fanout.
      const helperMediaOut = net.wireLog.filter(w => w.src === helperPeer && isCallV4Packet(w.payload))
      expect(helperMediaOut).toHaveLength(9)
      for (const pkt of aliceMediaOut) {
        expect(new TextDecoder().decode(pkt.payload)).not.toContain('TOP_SECRET')
      }

      // Helper + Bob + Carol + Dave all decrypted the exact plaintext!
      for (const idx of [1, 2, 3, 4]) {
        expect(received[idx]).toHaveLength(1)
        expect(received[idx][0].bytes).toEqual(secretPayload)
      }

      // Verify Carol leaving triggers epoch key rotation: even if Carol intercepts Epoch 2 packets, she cannot decrypt them!
      const prevEpoch = alice.metrics().epoch
      alice.removePeer(carolPeer)
      expect(alice.metrics().epoch).toBe(prevEpoch + 1)

      const postLeavePayload = new TextEncoder().encode('POST_LEAVE_SECRET_AUDIO')
      net.wireLog.length = 0
      await alice.sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq: 2, timestamp: 20000, bytes: postLeavePayload })
      await vi.advanceTimersByTimeAsync(50)

      // Bob decrypts post-leave Epoch 2 audio cleanly.
      expect(received[2].filter(f => f.trackId === TRACK_AUDIO)).toHaveLength(1)
      expect(received[2].find(f => f.trackId === TRACK_AUDIO)!.bytes).toEqual(postLeavePayload)

      // Even if a compromised helper still forwards Epoch 2 packets to Carol, Carol cannot decrypt them!
      const epoch2Pkt = net.wireLog.find(w => w.src === alicePeer && isCallV4Packet(w.payload))!.payload
      const beforeCarolCount = received[3].length
      await net.endpoint(helperPeer).sendDatagram({ dst: carolPeer, srcPort: 39512, dstPort: 39512, payload: epoch2Pkt })
      expect(received[3]).toHaveLength(beforeCarolCount)
    } finally {
      await Promise.all(transports.map(t => t.close()))
    }
  })

  it('auto-downgrades only a losing viewer from high to low while healthy viewer keeps HD', async () => {
    vi.useFakeTimers()
    const net = meshNetwork()
    const [aliceId, bobId, carolId] = await Promise.all([generateIdentity(), generateIdentity(), generateIdentity()])
    const alicePeer = canonicalPeer(toHex(aliceId.publicKey))
    const bobPeer = canonicalPeer(toHex(bobId.publicKey))
    const carolPeer = canonicalPeer(toHex(carolId.publicKey))

    const bobFrames: TransportMediaFrame[] = []
    const carolFrames: TransportMediaFrame[] = []
    const alice = new MeetingTransport(net.endpoint(alicePeer), room, {}, { identity: aliceId })
    const bob = new MeetingTransport(net.endpoint(bobPeer), room, { media: (_p, f) => bobFrames.push(f) }, { identity: bobId, layerRecoveryMs: 3000 })
    const carol = new MeetingTransport(net.endpoint(carolPeer), room, { media: (_p, f) => carolFrames.push(f) }, { identity: carolId, layerRecoveryMs: 3000 })

    try {
      alice.addPeer(bobPeer); alice.addPeer(carolPeer)
      bob.addPeer(alicePeer); bob.addPeer(carolPeer)
      carol.addPeer(alicePeer); carol.addPeer(bobPeer)
      alice.setState({ audioEnabled: false, videoEnabled: true, screenSharing: false })
      await vi.advanceTimersByTimeAsync(100)

      // Both Bob and Carol start on high (small 3-person room).
      expect(alice.demand().videoHigh).toBe(true)
      expect(alice.demand().videoLow).toBe(false)

      // Drop 50% of video packets destined to Bob; Carol has 0% loss.
      let count = 0
      net.setDropRule((src, dst, payload) => src === alicePeer && dst === bobPeer && isCallV4Packet(payload) && (++count % 2 === 0))

      for (let seq = 0; seq < 20; seq++) {
        await alice.sendMedia({ kind: 2, trackId: TRACK_VIDEO_HIGH, key: seq === 0, seq, timestamp: seq * 33000, bytes: new Uint8Array(1500) })
      }
      await vi.advanceTimersByTimeAsync(1100)

      // Bob automatically downgraded himself to low -> Alice now serves low to Bob AND high to Carol!
      expect(alice.demand().videoLow).toBe(true)
      expect(alice.demand().videoHigh).toBe(true)

      // Verify Bob receives low frames while Carol continues receiving high frames!
      bobFrames.length = 0; carolFrames.length = 0
      net.setDropRule(undefined)
      for (let seq = 20; seq < 25; seq++) {
        await alice.sendMedia({ kind: 2, trackId: TRACK_VIDEO_HIGH, key: seq === 20, seq, timestamp: seq * 33000, bytes: new Uint8Array(1500) })
        await alice.sendMedia({ kind: 2, trackId: TRACK_VIDEO_LOW, key: seq === 20, seq, timestamp: seq * 66000, bytes: new Uint8Array(500) })
      }
      expect(bobFrames.every(f => f.trackId === TRACK_VIDEO_LOW)).toBe(true)
      expect(carolFrames.every(f => f.trackId === TRACK_VIDEO_HIGH)).toBe(true)

      // After sustained healthy reception (3s) while Carol continues receiving HD, Bob upgrades back to high and Alice stops low encoder!
      for (let sec = 0; sec < 4; sec++) {
        for (let i = 0; i < 15; i++) {
          const seq = 25 + sec * 15 + i
          await alice.sendMedia({ kind: 2, trackId: TRACK_VIDEO_HIGH, key: i === 0, seq, timestamp: seq * 33000, bytes: new Uint8Array(1500) })
          await alice.sendMedia({ kind: 2, trackId: TRACK_VIDEO_LOW, key: i === 0, seq, timestamp: seq * 66000, bytes: new Uint8Array(500) })
        }
        await vi.advanceTimersByTimeAsync(1000)
      }
      expect(alice.demand().videoHigh).toBe(true)
      expect(alice.demand().videoLow).toBe(false)
    } finally {
      await alice.close(); await bob.close(); await carol.close()
    }
  })

  it('converges a symmetric-NAT leaf onto assisted mode via direct-capable helpers without electing seed-only peers', async () => {
    vi.useFakeTimers()
    const net = meshNetwork()
    const ids = await Promise.all([0, 1, 2, 3, 4].map(() => generateIdentity()))
    const peers = ids.map(id => canonicalPeer(toHex(id.publicKey)))
    const [natLeafPeer, ...desktopPeers] = peers
    const desktopDirect = new Set(desktopPeers)
    const transports = peers.map((peer, idx) => new MeetingTransport(net.endpoint(peer), room, {}, {
      identity: ids[idx],
      // Peer 0 has zero direct WebRTC links (symmetric NAT / seed-only); peers 1..4 have direct links to each other.
      getDirectPeers: () => idx === 0 ? new Set() : new Set([...desktopDirect].filter(p => p !== peer)),
    }))
    try {
      for (let i = 0; i < peers.length; i++) {
        for (let j = 0; j < peers.length; j++) if (i !== j) transports[i].addPeer(peers[j])
      }
      await vi.advanceTimersByTimeAsync(200)
      for (const t of transports) {
        expect(t.metrics().mode).toBe('assisted')
        expect(t.metrics().eligibleHelpers).not.toContain(natLeafPeer)
        expect(t.metrics().eligibleHelpers.length).toBe(4)
      }
    } finally {
      await Promise.all(transports.map(t => t.close()))
    }
  })

  it('batches audio origin commitments under rate limits and tolerates dropped commits without false forgery alerts', async () => {
    vi.useFakeTimers()
    const net = meshNetwork()
    const [aliceId, bobId] = await Promise.all([generateIdentity(), generateIdentity()])
    const alicePeer = canonicalPeer(toHex(aliceId.publicKey))
    const bobPeer = canonicalPeer(toHex(bobId.publicKey))
    const alice = new MeetingTransport(net.endpoint(alicePeer), room, {}, { identity: aliceId })
    const bob = new MeetingTransport(net.endpoint(bobPeer), room, {}, { identity: bobId })
    try {
      alice.addPeer(bobPeer)
      bob.addPeer(alicePeer)
      await vi.advanceTimersByTimeAsync(50)
      net.wireLog.length = 0

      // Drop the very first origin commit packet (IC4C binary or legacy JSON) to simulate unreliable UDP loss.
      const isOriginCommitWire = (payload: Uint8Array) =>
        isOriginCommitPacket(payload) || (payload[0] === 0x7b && new TextDecoder().decode(payload).includes('"origin_commit"'))
      let droppedCommits = 0
      net.setDropRule((_src, _dst, payload) => {
        if (isOriginCommitWire(payload) && droppedCommits === 0) {
          droppedCommits++
          return true
        }
        return false
      })

      for (let seq = 1; seq <= 48; seq++) {
        await alice.sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq, timestamp: seq * 20_000, bytes: new Uint8Array(24).fill(seq) })
        await vi.advanceTimersByTimeAsync(20)
      }

      const commitPackets = net.wireLog.filter(p => isOriginCommitWire(p.payload))
      expect(commitPackets.length).toBeGreaterThanOrEqual(2)
      expect(commitPackets.length).toBeLessThanOrEqual(6)
      // Compact binary IC4C packets should be >3x smaller than JSON (~449B for 16 entries).
      expect(commitPackets.every(p => isOriginCommitPacket(p.payload) && p.payload.byteLength < 550)).toBe(true)
      expect(droppedCommits).toBe(1)
      expect(bob.metrics().originVerified).toBeGreaterThanOrEqual(16)
      expect(bob.metrics().originForged).toBe(0)
    } finally {
      await alice.close(); await bob.close()
    }
  })

  it('fails over immediately on direct WebRTC disconnect without stale remoteCap.direct stickiness', async () => {
    vi.useFakeTimers()
    const net = meshNetwork()
    const ids = await Promise.all([0, 1, 2, 3, 4, 5].map(() => generateIdentity()))
    const peers = ids.map(id => canonicalPeer(toHex(id.publicKey)))
    const [alicePeer, h1Peer, h2Peer, bobPeer, carolPeer, davePeer] = peers
    const received = peers.map(() => [] as TransportMediaFrame[])
    const directMaps = peers.map((_, i) => new Set(peers.filter((__, j) => j !== i)))

    const transports = peers.map((peer, idx) => new MeetingTransport(net.endpoint(peer), room, {
      media: (_p, f) => received[idx].push(f),
    }, {
      identity: ids[idx],
      mobile: idx !== 1 && idx !== 2,
      uplinkKbps: idx === 1 || idx === 2 ? 50_000 : 4_000,
      maxFanout: idx === 1 || idx === 2 ? 16 : 0,
      getDirectPeers: () => new Set(directMaps[idx]),
    }))
    const [alice, , , bob, carol, dave] = transports

    try {
      for (let i = 0; i < peers.length; i++) {
        for (let j = 0; j < peers.length; j++) if (i !== j) transports[i].addPeer(peers[j])
      }
      alice.setState({ audioEnabled: true, videoEnabled: false, screenSharing: false })
      await vi.advanceTimersByTimeAsync(100)

      const primary = alice.metrics().activeHelpers[alicePeer]!
      expect([h1Peer, h2Peer]).toContain(primary)
      const standby = primary === h1Peer ? h2Peer : h1Peer

      await alice.sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq: 1, timestamp: 20_000, bytes: new Uint8Array(40).fill(11) })
      await vi.advanceTimersByTimeAsync(40)
      expect(received[3]).toHaveLength(1)

      // Drop primary helper's direct WebRTC links and drop packets to/from primary (no leave message).
      net.setDropRule((src, dst) => src === primary || dst === primary)
      for (let i = 0; i < peers.length; i++) {
        if (peers[i] === primary) continue
        directMaps[i].delete(primary)
        transports[i].onDirectDisconnected(primary)
        transports[i].refreshTopology()
      }
      await vi.advanceTimersByTimeAsync(50)

      // Immediate failover (<100ms, NOT 15s!) to standby helper with zero stale remoteCap.direct stickiness!
      expect(bob.metrics().activeHelpers[alicePeer]).toBe(standby)
      expect(carol.metrics().activeHelpers[alicePeer]).toBe(standby)
      expect(dave.metrics().activeHelpers[alicePeer]).toBe(standby)

      const beforeBob = received[3].length
      const beforeCarol = received[4].length
      const beforeDave = received[5].length
      await alice.sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq: 2, timestamp: 40_000, bytes: new Uint8Array(40).fill(22) })
      await vi.advanceTimersByTimeAsync(40)

      expect(received[3].length).toBe(beforeBob + 1)
      expect(received[4].length).toBe(beforeCarol + 1)
      expect(received[5].length).toBe(beforeDave + 1)
      expect(received[3].at(-1)!.bytes[0]).toBe(22)
    } finally {
      await Promise.all(transports.map(t => t.close()))
    }
  })

  it('recovers in ~4.5s from silent blackhole of 1 helper, n helpers simultaneously, and all helpers', async () => {
    vi.useFakeTimers()
    const net = meshNetwork()
    const ids = await Promise.all(Array.from({ length: 8 }, () => generateIdentity()))
    const peers = ids.map(id => canonicalPeer(toHex(id.publicKey)))
    const [alicePeer, h1, h2, h3, h4] = peers
    const helperPeers = [h1, h2, h3, h4]
    const received = peers.map(() => [] as TransportMediaFrame[])

    const transports = peers.map((peer, idx) => new MeetingTransport(net.endpoint(peer), room, {
      media: (_p, f) => received[idx].push(f),
    }, {
      identity: ids[idx],
      mobile: idx === 0 || idx >= 5,
      uplinkKbps: idx >= 1 && idx <= 4 ? 50_000 : 4_000,
      maxFanout: idx >= 1 && idx <= 4 ? 16 : 0,
      helperStaleMs: 4500,
    }))
    const [alice] = transports
    const leafIdx = 5

    try {
      for (let i = 0; i < peers.length; i++) {
        for (let j = 0; j < peers.length; j++) if (i !== j) transports[i].addPeer(peers[j])
      }
      alice.setState({ audioEnabled: true, videoEnabled: false, screenSharing: false })
      await vi.advanceTimersByTimeAsync(100)

      const dead = new Set<string>()
      net.setDropRule((src, dst) => dead.has(src) || dead.has(dst))

      // 1. Drop 1 helper silently (no leave, no WebRTC disconnect event).
      const firstPrimary = transports[leafIdx].metrics().activeHelpers[alicePeer]!
      expect(helperPeers).toContain(firstPrimary)
      dead.add(firstPrimary)
      await vi.advanceTimersByTimeAsync(5500)

      const secondPrimary = transports[leafIdx].metrics().activeHelpers[alicePeer]!
      expect(secondPrimary).toBeTruthy()
      expect(secondPrimary).not.toBe(firstPrimary)
      expect(helperPeers).toContain(secondPrimary)

      const count1 = received[leafIdx].length
      await alice.sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq: 10, timestamp: 200_000, bytes: new Uint8Array(32).fill(33) })
      await vi.advanceTimersByTimeAsync(40)
      expect(received[leafIdx].length).toBe(count1 + 1)

      // 2. Simultaneously blackhole n=2 more helpers (current primary + one standby) -> ONE ~5s failover window!
      const remaining = helperPeers.filter(h => !dead.has(h))
      dead.add(secondPrimary)
      const extraDead = remaining.find(h => h !== secondPrimary)!
      dead.add(extraDead)
      const lastSurvivor = helperPeers.find(h => !dead.has(h))!
      await vi.advanceTimersByTimeAsync(5500)

      expect(transports[leafIdx].metrics().activeHelpers[alicePeer]).toBe(lastSurvivor)
      const count2 = received[leafIdx].length
      await alice.sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq: 11, timestamp: 220_000, bytes: new Uint8Array(32).fill(44) })
      await vi.advanceTimersByTimeAsync(40)
      expect(received[leafIdx].length).toBe(count2 + 1)

      // 3. Drop the last helper (0 helpers remain in 8-peer room <= 12) -> falls back to direct mesh cleanly!
      dead.add(lastSurvivor)
      await vi.advanceTimersByTimeAsync(5500)
      expect(transports[leafIdx].metrics().mode).toBe('mesh')
      const count3 = received[leafIdx].length
      await alice.sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq: 12, timestamp: 240_000, bytes: new Uint8Array(32).fill(55) })
      await vi.advanceTimersByTimeAsync(40)
      expect(received[leafIdx].length).toBe(count3 + 1)
    } finally {
      await Promise.all(transports.map(t => t.close()))
    }
  })

  it('enters degraded 0-helper mode in >12-peer rooms and caps direct audio instead of exploding to full mesh', async () => {
    vi.useFakeTimers()
    const net = meshNetwork()
    const N = 13
    const ids = await Promise.all(Array.from({ length: N }, () => generateIdentity()))
    const peers = ids.map(id => canonicalPeer(toHex(id.publicKey)))
    const helperPeer = peers[0]

    const transports = peers.map((peer, idx) => new MeetingTransport(net.endpoint(peer), room, {}, {
      identity: ids[idx],
      mobile: idx !== 0,
      uplinkKbps: idx === 0 ? 50_000 : 4_000,
      maxFanout: idx === 0 ? 16 : 0,
      helperStaleMs: 4500,
    }))

    try {
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) if (i !== j) transports[i].addPeer(peers[j])
      }
      for (let i = 1; i < N; i++) {
        transports[i].setState({ audioEnabled: true, videoEnabled: false, screenSharing: false })
      }
      await vi.advanceTimersByTimeAsync(150)

      expect(transports[1].metrics().healthMode).toBe('assisted')

      // Blackhole the sole helper silently -> all 12 mobile peers enter degraded mode with audio cap = 2.
      net.setDropRule((src, dst) => src === helperPeer || dst === helperPeer)
      await vi.advanceTimersByTimeAsync(5500)

      expect(transports[1].metrics().healthMode).toBe('degraded')
      expect(transports[1].metrics().recommendedAudioCap).toBe(2)

      // Every non-deafened listener in degraded mode subscribes to at most 2 direct speakers (NOT 11× full mesh!).
      const speakersReachingPeer1 = new Set<string>()
      for (let s = 2; s < N; s++) {
        net.wireLog.length = 0
        await transports[s].sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq: 1, timestamp: 20_000, bytes: new Uint8Array(40).fill(7) })
        if (net.wireLog.some(w => w.src === peers[s] && w.dst === peers[1] && isCallV4Packet(w.payload))) {
          speakersReachingPeer1.add(peers[s])
        }
      }
      expect(speakersReachingPeer1.size).toBeGreaterThanOrEqual(1)
      expect(speakersReachingPeer1.size).toBeLessThanOrEqual(2)

      // Verify deafening immediately stops all incoming audio subscriptions.
      transports[1].setAudioListenEnabled(false)
      await vi.advanceTimersByTimeAsync(50)
      let peer1ReceivedAfterDeafen = 0
      for (let s = 2; s < N; s++) {
        net.wireLog.length = 0
        await transports[s].sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq: 2, timestamp: 40_000, bytes: new Uint8Array(40).fill(8) })
        if (net.wireLog.some(w => w.src === peers[s] && w.dst === peers[1] && isCallV4Packet(w.payload))) {
          peer1ReceivedAfterDeafen++
        }
      }
      expect(peer1ReceivedAfterDeafen).toBe(0)
    } finally {
      await Promise.all(transports.map(t => t.close()))
    }
  }, 15_000)

  it('bundles concurrent encrypted audio frames across speakers into one IC4B datagram per tick (and raw IC04 when k=1)', async () => {
    vi.useFakeTimers()
    const net = meshNetwork()
    const ids = await Promise.all([0, 1, 2, 3, 4, 5].map(() => generateIdentity()))
    const peers = ids.map(id => canonicalPeer(toHex(id.publicKey)))
    const [s1Peer, s2Peer, s3Peer, helperPeer, l1Peer, l2Peer] = peers
    const received = peers.map(() => [] as Array<{ from: string; frame: TransportMediaFrame }>)

    const transports = peers.map((peer, idx) => new MeetingTransport(net.endpoint(peer), room, {
      media: (from, frame) => received[idx].push({ from, frame }),
    }, {
      identity: ids[idx],
      mobile: idx !== 3,
      uplinkKbps: idx === 3 ? 50_000 : 4_000,
      maxFanout: idx === 3 ? 16 : 0,
      audioBundleWindowMs: 20,
    }))
    const [s1, s2, s3, helper] = transports

    try {
      for (let i = 0; i < peers.length; i++) {
        for (let j = 0; j < peers.length; j++) if (i !== j) transports[i].addPeer(peers[j])
      }
      for (const spk of [s1, s2, s3]) spk.setState({ audioEnabled: true, videoEnabled: false, screenSharing: false })
      await vi.advanceTimersByTimeAsync(100)

      expect(s1.metrics().activeHelpers[s1Peer]).toBe(helperPeer)
      expect(s2.metrics().activeHelpers[s2Peer]).toBe(helperPeer)
      expect(s3.metrics().activeHelpers[s3Peer]).toBe(helperPeer)

      // 1. All 3 speakers transmit in the same 20ms tick -> helper packs 1 IC4B bundle per listener!
      net.wireLog.length = 0
      await s1.sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq: 1, timestamp: 20_000, bytes: new Uint8Array(48).fill(0xa1) })
      await s2.sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq: 1, timestamp: 20_000, bytes: new Uint8Array(48).fill(0xb2) })
      await s3.sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq: 1, timestamp: 20_000, bytes: new Uint8Array(48).fill(0xc3) })
      await vi.advanceTimersByTimeAsync(25)

      const bundlesToL1 = net.wireLog.filter(w => w.src === helperPeer && w.dst === l1Peer && isCallV4Bundle(w.payload))
      const bundlesToL2 = net.wireLog.filter(w => w.src === helperPeer && w.dst === l2Peer && isCallV4Bundle(w.payload))
      expect(bundlesToL1).toHaveLength(1)
      expect(bundlesToL2).toHaveLength(1)
      expect(helper.metrics().forwarderStats!.audioBundlesSent).toBeGreaterThanOrEqual(2)
      expect(helper.metrics().forwarderStats!.audioFramesBundled).toBeGreaterThanOrEqual(6)

      // Both listeners unpacked and decrypted all 3 speakers cleanly!
      for (const lIdx of [4, 5]) {
        const senders = new Set(received[lIdx].map(r => r.from))
        expect(senders).toEqual(new Set([s1Peer, s2Peer, s3Peer]))
        expect(received[lIdx].find(r => r.from === s1Peer)!.frame.bytes[0]).toBe(0xa1)
        expect(received[lIdx].find(r => r.from === s2Peer)!.frame.bytes[0]).toBe(0xb2)
        expect(received[lIdx].find(r => r.from === s3Peer)!.frame.bytes[0]).toBe(0xc3)
      }

      // 2. Single speaker only (k=1) -> helper sends raw IC04 with zero IC4B overhead!
      net.wireLog.length = 0
      await s1.sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq: 2, timestamp: 40_000, bytes: new Uint8Array(48).fill(0xd4) })
      await vi.advanceTimersByTimeAsync(25)

      const rawToL1 = net.wireLog.filter(w => w.src === helperPeer && w.dst === l1Peer && isCallV4Packet(w.payload))
      const bundleToL1 = net.wireLog.filter(w => w.src === helperPeer && w.dst === l1Peer && isCallV4Bundle(w.payload))
      expect(rawToL1).toHaveLength(1)
      expect(bundleToL1).toHaveLength(0)
    } finally {
      await Promise.all(transports.map(t => t.close()))
    }
  })

  it('relays compact binary IC4C origin commits via off-path standby (O(1) upload) and catches primary helper forgery', async () => {
    vi.useFakeTimers()
    const net = meshNetwork()
    const ids = await Promise.all([0, 1, 2, 3, 4, 5].map(() => generateIdentity()))
    const peers = ids.map(id => canonicalPeer(toHex(id.publicKey)))
    const [alicePeer, h1Peer, h2Peer, bobPeer] = peers
    const forgeries: Array<{ sender: string; via: string }> = []

    const transports = peers.map((peer, idx) => new MeetingTransport(net.endpoint(peer), room, {
      originForgery: idx === 3 ? (sender, via) => forgeries.push({ sender, via }) : undefined,
    }, {
      identity: ids[idx],
      mobile: idx !== 1 && idx !== 2,
      uplinkKbps: idx === 1 || idx === 2 ? 50_000 : 4_000,
      maxFanout: idx === 1 || idx === 2 ? 16 : 0,
    }))
    const [alice, , , bob, carol, dave] = transports

    try {
      for (let i = 0; i < peers.length; i++) {
        for (let j = 0; j < peers.length; j++) if (i !== j) transports[i].addPeer(peers[j])
      }
      alice.setState({ audioEnabled: true, videoEnabled: false, screenSharing: false })
      await vi.advanceTimersByTimeAsync(100)

      const primary = bob.metrics().activeHelpers[alicePeer]!
      const standby = primary === h1Peer ? h2Peer : h1Peer
      expect([h1Peer, h2Peer]).toContain(primary)

      // Send 16 real-paced (20ms) audio frames -> flushes 1 IC4C batch at the 300ms window.
      net.wireLog.length = 0
      for (let seq = 1; seq <= 16; seq++) {
        await alice.sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq, timestamp: seq * 20_000, bytes: new Uint8Array(32).fill(seq) })
        await vi.advanceTimersByTimeAsync(20)
      }
      await vi.advanceTimersByTimeAsync(20)

      // Alice uploaded IC4C ONCE to the off-path standby helper (O(1) upload, NOT 5x!).
      const aliceCommits = net.wireLog.filter(w => w.src === alicePeer && isOriginCommitPacket(w.payload))
      expect(aliceCommits).toHaveLength(1)
      expect(aliceCommits[0].dst).toBe(standby)

      // Standby relayed IC4C to all other peers -> Bob/Carol/Dave verified frames with zero forgeries!
      expect(bob.metrics().originVerified).toBeGreaterThanOrEqual(10)
      expect(carol.metrics().originVerified).toBeGreaterThanOrEqual(10)
      expect(dave.metrics().originVerified).toBeGreaterThanOrEqual(10)
      expect(bob.metrics().originForged).toBe(0)

      // Simulate primary helper forging seq 20 using Alice's sender key (same epoch, wrong ciphertext!).
      // Grab Alice's local media key via the helper's own KeyRing (a helper is a room participant!).
      const primaryIdx = peers.indexOf(primary)
      const primaryMediaKey = (transports[primaryIdx] as any).keyRing.remoteMediaKey(senderTagFromPeer(alicePeer), alice.metrics().epoch) as Uint8Array
      const roomTag = computeRoomTag(room)
      const forgeHeader = {
        roomTag,
        senderTag: senderTagFromPeer(alicePeer),
        trackId: TRACK_AUDIO as TrackId,
        flags: FLAG_ENCRYPTED,
        keyEpoch: alice.metrics().epoch,
        seq: 20,
        timestampUs: 400_000,
      }
      const forgedPkt = encodeCallV4({
        ...forgeHeader,
        payload: sealCallV4Frame(primaryMediaKey, forgeHeader, new Uint8Array(32).fill(0xee)),
      })[0]

      // Primary injects the forged seq 20 to Bob ahead of Alice's real seq 20!
      await net.endpoint(primary).sendDatagram({ dst: bobPeer, srcPort: 39512, dstPort: 39512, payload: forgedPkt })

      // Alice sends real seq 17..32 -> off-path standby delivers authentic IC4C to Bob -> Bob catches primary!
      for (let seq = 17; seq <= 32; seq++) {
        await alice.sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq, timestamp: seq * 20_000, bytes: new Uint8Array(32).fill(seq) })
      }
      await vi.advanceTimersByTimeAsync(40)

      expect(bob.metrics().originForged).toBeGreaterThanOrEqual(1)
      expect(forgeries).toContainEqual({ sender: alicePeer, via: primary })
      // Bob automatically marked forging primary helper unhealthy and failed over to standby!
      expect(bob.metrics().activeHelpers[alicePeer]).toBe(standby)
    } finally {
      await Promise.all(transports.map(t => t.close()))
    }
  })

  it('shards HD video across multiple helpers in a 16-peer room while keeping audio on 1 helper', { timeout: 15_000 }, async () => {
    vi.useFakeTimers()
    const net = meshNetwork()
    const ids = await Promise.all(Array.from({ length: 16 }, () => generateIdentity()))
    const peers = ids.map(id => canonicalPeer(toHex(id.publicKey)))
    const presenterPeer = peers[0]
    const receivedAudio = Array.from({ length: 16 }, () => 0)
    const receivedHd = Array.from({ length: 16 }, () => 0)

    // Peer 0 = presenter (mobile/non-helper), peers 1..4 = desktop helpers, peers 5..15 = mobile viewers.
    const transports = peers.map((peer, idx) => new MeetingTransport(net.endpoint(peer), room, {
      media: (_from, frame) => {
        if (frame.trackId === TRACK_AUDIO) receivedAudio[idx]++
        if (frame.trackId === TRACK_VIDEO_HIGH) receivedHd[idx]++
      },
    }, {
      identity: ids[idx],
      mobile: idx < 1 || idx > 4,
      uplinkKbps: idx >= 1 && idx <= 4 ? 50_000 : 4_000,
      maxFanout: idx >= 1 && idx <= 4 ? 16 : 0,
    }))

    try {
      for (let i = 0; i < peers.length; i++) {
        for (let j = 0; j < peers.length; j++) if (i !== j) transports[i].addPeer(peers[j])
      }
      transports[0].setState({ audioEnabled: true, videoEnabled: true, screenSharing: false })
      for (let i = 1; i < peers.length; i++) {
        transports[i].setViewport(presenterPeer)
      }
      await vi.advanceTimersByTimeAsync(150)

      net.wireLog.length = 0
      await transports[0].sendMedia({ kind: 1, trackId: TRACK_AUDIO, key: true, seq: 1, timestamp: 20_000, bytes: new Uint8Array(40).fill(0x11) })
      await transports[0].sendMedia({ kind: 2, trackId: TRACK_VIDEO_HIGH, key: true, seq: 1, timestamp: 33_000, bytes: new Uint8Array(4500).fill(0x22) })
      await vi.advanceTimersByTimeAsync(40)

      const presenterAudioTargets = new Set(
        net.wireLog
          .filter(w => w.src === presenterPeer && isCallV4Packet(w.payload) && peekCallV4Header(w.payload)?.trackId === TRACK_AUDIO)
          .map(w => w.dst),
      )
      const presenterHdTargets = new Set(
        net.wireLog
          .filter(w => w.src === presenterPeer && isCallV4Packet(w.payload) && peekCallV4Header(w.payload)?.trackId === TRACK_VIDEO_HIGH)
          .map(w => w.dst),
      )

      // At 16 peers with 4 helpers: audio uses 1 helper (ceil(15/16)=1), HD shards across 3 helpers (ceil(15/5)=3)!
      expect(presenterAudioTargets.size).toBe(1)
      expect(presenterHdTargets.size).toBe(3)
      // Audio helper is always a subset of HD upload helpers (zero extra links for listeners on helper #1).
      for (const h of presenterAudioTargets) expect(presenterHdTargets.has(h)).toBe(true)

      // All 15 remote peers received both the audio frame and the multi-fragment HD keyframe.
      for (let i = 1; i < peers.length; i++) {
        expect(receivedAudio[i]).toBeGreaterThanOrEqual(1)
        expect(receivedHd[i]).toBeGreaterThanOrEqual(1)
      }
    } finally {
      await Promise.all(transports.map(t => t.close()))
    }
  })
})
