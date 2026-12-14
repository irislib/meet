import { get } from 'svelte/store'
import { afterEach, expect, it, vi } from 'vitest'
import {
  MAX_DIRECT_WEBRTC_CONNECTIONS,
  localMedia,
  meetingError,
  setMirrorVideo,
  shouldMirrorLocalVideo,
  startScreenShare,
  stopLocalStream,
  stopScreenShare,
  switchCamera,
  toggleMirrorVideo,
  toggleVideo,
} from './meetingSession'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

afterEach(() => {
  stopLocalStream()
  vi.unstubAllGlobals()
  meetingError.set('')
})

it('explains when the browser has no screen capture API', async () => {
  vi.stubGlobal('navigator', { mediaDevices: {} })
  expect(await startScreenShare()).toBe(false)
  expect(get(meetingError)).toBe('To share your screen, open this meeting in a desktop browser.')
  expect(get(localMedia).screenSharing).toBe(false)
})

it('starts and stops sharing when the browser provides a screen track', async () => {
  const track = { stop: vi.fn() }
  const stream = { getVideoTracks: () => [track], getTracks: () => [track] }
  vi.stubGlobal('navigator', { mediaDevices: { getDisplayMedia: async () => stream } })
  try {
    expect(await startScreenShare()).toBe(true)
    expect(get(localMedia).screenStream).toBe(stream)
  } finally { await stopScreenShare() }
  expect(track.stop).toHaveBeenCalledOnce()
  expect(get(localMedia).screenSharing).toBe(false)
})

it('mirrors front and desktop cameras by default, never rear cameras or screen shares', () => {
  expect(shouldMirrorLocalVideo({ screenSharing: false, videoFacingMode: 'user', mirrorVideo: true })).toBe(true)
  expect(shouldMirrorLocalVideo({ screenSharing: false, videoFacingMode: null, mirrorVideo: true })).toBe(true)
  expect(shouldMirrorLocalVideo({ screenSharing: false, videoFacingMode: 'environment', mirrorVideo: true })).toBe(false)
  expect(shouldMirrorLocalVideo({ screenSharing: true, videoFacingMode: 'user', mirrorVideo: true })).toBe(false)
  expect(shouldMirrorLocalVideo({ screenSharing: false, videoFacingMode: 'user', mirrorVideo: false })).toBe(false)
})

it('persists mirror video preference across stream resets', () => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value) },
  })
  stopLocalStream()
  expect(get(localMedia).mirrorVideo).toBe(true)
  expect(toggleMirrorVideo()).toBe(false)
  expect(get(localMedia).mirrorVideo).toBe(false)
  stopLocalStream()
  expect(get(localMedia).mirrorVideo).toBe(false)
  setMirrorVideo(true)
  expect(get(localMedia).mirrorVideo).toBe(true)
})

it('tracks camera facingMode and unmirrors rear cameras automatically', async () => {
  class FakeMediaStream {
    private tracks: Array<{ kind: string; readyState: string; enabled: boolean; stop: () => void; getSettings: () => MediaTrackSettings }>
    constructor(tracks: Array<{ kind: string; readyState: string; enabled: boolean; stop: () => void; getSettings: () => MediaTrackSettings }>) {
      this.tracks = tracks
    }
    getTracks() { return this.tracks }
  }
  const frontTrack = {
    kind: 'video',
    readyState: 'live',
    enabled: true,
    stop: vi.fn(),
    getSettings: () => ({ deviceId: 'front-cam', facingMode: 'user' }),
  }
  const rearTrack = {
    kind: 'video',
    readyState: 'live',
    enabled: true,
    stop: vi.fn(),
    getSettings: () => ({ deviceId: 'rear-cam', facingMode: 'environment' }),
  }
  const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
    const video = constraints.video as MediaTrackConstraints
    const deviceId = (video?.deviceId as { exact?: string } | undefined)?.exact
    return new FakeMediaStream([deviceId === 'rear-cam' ? rearTrack : frontTrack])
  })
  vi.stubGlobal('MediaStream', FakeMediaStream)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })

  expect(await toggleVideo()).toBe(true)
  expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({
    video: expect.objectContaining({ facingMode: { ideal: 'user' } }),
  }))
  expect(get(localMedia).videoFacingMode).toBe('user')
  expect(shouldMirrorLocalVideo(get(localMedia))).toBe(true)

  await switchCamera('rear-cam')
  expect(get(localMedia).videoFacingMode).toBe('environment')
  expect(shouldMirrorLocalVideo(get(localMedia))).toBe(false)
  expect(frontTrack.stop).toHaveBeenCalledOnce()
})

it('bounds direct WebRtcTransport connections explicitly to 12 for scalable group calls', () => {
  expect(MAX_DIRECT_WEBRTC_CONNECTIONS).toBe(12)
  const source = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'meetingSession.ts'), 'utf8')
  expect(source).toMatch(/new WebRtcTransport\(\{[\s\S]*?maxConnections:\s*MAX_DIRECT_WEBRTC_CONNECTIONS/)
})
