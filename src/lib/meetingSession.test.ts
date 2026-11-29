import { get } from 'svelte/store'
import { afterEach, expect, it, vi } from 'vitest'
import { localMedia, meetingError, startScreenShare, stopScreenShare } from './meetingSession'

afterEach(() => {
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
