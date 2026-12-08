import { afterEach, expect, it, vi } from 'vitest'
import { MeetingMedia } from './meetingMedia'

// The sensor stays landscape. The video element reports the upright size and
// a native VideoFrame can carry the transform separately from its pixels.
async function startCamera() {
  vi.useFakeTimers()
  const camera = {
    videoWidth: 640, videoHeight: 360, readyState: 2,
    rotation: 0, flip: false, play: async () => {}, pause() {},
  }
  const videos = [camera, { ...camera }]
  const track = { getSettings: () => ({ width: 640, height: 360 }) }
  const drawImage = vi.fn()
  const encode = vi.fn()
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', {
    createElement: (tag: string) => tag === 'video' ? videos.shift() : { getContext: () => ({ drawImage }) },
  })
  vi.stubGlobal('MediaStream', class {
    getAudioTracks() { return [] }
    getVideoTracks() { return [track] }
  })
  vi.stubGlobal('AudioContext', class {
    audioWorklet = { addModule: async () => {} }
    resume = async () => {}
    close = async () => {}
  })
  vi.stubGlobal('AudioWorkletNode', class {})
  vi.stubGlobal('VideoDecoder', class {})
  vi.stubGlobal('VideoEncoder', class {
    static isConfigSupported = async () => ({ supported: true })
    state = 'configured'
    encodeQueueSize = 0
    config?: VideoEncoderConfig
    configure(config: VideoEncoderConfig) { this.config = config }
    encode(frame: VideoFrame, options: VideoEncoderEncodeOptions) { encode(this.config, frame, options) }
    close() { this.state = 'closed' }
  })
  vi.stubGlobal('VideoFrame', class {
    rotation: number | undefined
    flip: boolean | undefined
    constructor(source: typeof camera | HTMLCanvasElement) {
      this.rotation = 'videoWidth' in source ? source.rotation : 0
      this.flip = 'videoWidth' in source ? source.flip : false
    }
    close() {}
  })
  const media = await MeetingMedia.open(async () => {}, () => {}, () => {}, () => {})
  await media.setCapture(new MediaStream(), null, false, true)
  return { video: camera, media, drawImage, encode }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('sends an upright portrait keyframe when the same camera turns during a call', async () => {
  const { media, video, encode, drawImage } = await startCamera()
  try {
    await vi.advanceTimersToNextTimerAsync()
    expect(encode.mock.lastCall?.[0]).toMatchObject({ width: 640, height: 360 })
    expect(drawImage).not.toHaveBeenCalled()
    Object.assign(video, { videoWidth: 360, videoHeight: 640, rotation: 90 })
    await vi.advanceTimersToNextTimerAsync()
    expect(encode.mock.lastCall).toMatchObject([
      { width: 360, height: 640 }, { rotation: 0, flip: false }, { keyFrame: true },
    ])
    expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 360, 640)

    // Return to landscape at a higher capture resolution than the HD layer.
    Object.assign(video, { videoWidth: 1920, videoHeight: 1080, rotation: 0 })
    await vi.advanceTimersToNextTimerAsync()
    expect(encode.mock.lastCall).toMatchObject([
      { width: 1280, height: 720 }, { rotation: 0, flip: false }, { keyFrame: true },
    ])
    expect(drawImage).toHaveBeenLastCalledWith(video, 0, 0, 1280, 720)
  } finally { media.close() }
})

it.each([{ rotation: 180, flip: false }, { rotation: 0, flip: true }, { rotation: undefined, flip: undefined }])(
  'bakes a same-size camera transform into the outgoing pixels (%o)', async transform => {
    const { media, video, encode, drawImage } = await startCamera()
    try {
      Object.assign(video, transform)
      await vi.advanceTimersToNextTimerAsync()
      expect(encode.mock.lastCall?.[1]).toMatchObject({ rotation: 0, flip: false })
      expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 640, 360)
    } finally { media.close() }
  },
)

it('spaces steady-state periodic keyframes to 3s while honoring immediate keyframe requests', async () => {
  const { media, encode } = await startCamera()
  try {
    await vi.advanceTimersToNextTimerAsync()
    expect(encode.mock.lastCall?.[2]).toEqual({ keyFrame: true })

    // Advance 2s: frames should be delta frames, not 1s periodic keyframes.
    await vi.advanceTimersByTimeAsync(2000)
    const middleKeyframes = encode.mock.calls.slice(1).filter(call => call[2]?.keyFrame)
    expect(middleKeyframes).toHaveLength(0)

    // Advance past 3s: next periodic keyframe fires.
    await vi.advanceTimersByTimeAsync(1100)
    const periodicKeyframes = encode.mock.calls.slice(1).filter(call => call[2]?.keyFrame)
    expect(periodicKeyframes.length).toBeGreaterThanOrEqual(1)

    // Explicit keyframe request still fires on the very next encoded frame.
    const before = encode.mock.calls.length
    media.requestKeyframe()
    await vi.advanceTimersToNextTimerAsync()
    expect(encode.mock.calls[before]?.[2]).toEqual({ keyFrame: true })
  } finally { media.close() }
})
