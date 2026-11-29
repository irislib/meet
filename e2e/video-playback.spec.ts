import { test, expect } from '@playwright/test'

test('the receiving camera tile preserves pixels and aspect ratio as the sender rotates', async ({ page: sender, browser }) => {
  const receiver = await browser.newPage()
  try {
    await sender.goto('/')
    await sender.evaluate(() => {
      const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = async constraints => {
        if (!constraints?.video) return getUserMedia(constraints)
        const sensor = document.createElement('canvas')
        sensor.width = 320
        sensor.height = 180
        const ctx = sensor.getContext('2d')!
        ctx.fillStyle = 'red'
        ctx.fillRect(0, 0, 160, 180)
        ctx.fillStyle = 'blue'
        ctx.fillRect(160, 0, 160, 180)

        const track = new (window as any).MediaStreamTrackGenerator({ kind: 'video' })
        const writer = track.writable.getWriter()
        // Like a phone camera, keep the sensor pixels fixed while rotating
        // the frame via metadata on the same live track.
        const timer = setInterval(async () => {
          if (track.readyState === 'ended') { clearInterval(timer); return }
          const init = { timestamp: Math.round(performance.now() * 1000), rotation: (window as any).__cameraRotation ?? 0 }
          const frame = new VideoFrame(sensor, init)
          try { await writer.write(frame) } finally { frame.close() }
        }, 100)
        return new MediaStream([track])
      }
    })
    await sender.getByRole('button', { name: 'Join', exact: true }).click()
    await sender.getByRole('button', { name: 'Start Meeting', exact: true }).click()
    await expect(sender.getByText('(You)')).toBeVisible()
    await receiver.goto(sender.url())
    await receiver.getByRole('button', { name: 'Join Meeting', exact: true }).click()
    await expect(receiver.getByTestId('video-tile')).toHaveCount(2)
    await sender.getByTitle('Turn on camera').click()

    const video = receiver.locator('video').filter({ visible: true })
    for (const [rotation, width, height, corners] of [
      [0, 320, 180, 'RBRB'], [90, 180, 320, 'RRBB'],
      [270, 180, 320, 'BBRR'], [180, 320, 180, 'BRBR'],
    ] as const) {
      await sender.evaluate(angle => { (window as any).__cameraRotation = angle }, rotation)
      await expect.poll(() => video.evaluate((el: HTMLVideoElement) => {
        if (el.readyState < 2) return null
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 2
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(el, 0, 0, 2, 2)
        const pixels = ctx.getImageData(0, 0, 2, 2).data
        const corners = [0, 4, 8, 12].map(i => pixels[i] > pixels[i + 2] ? 'R' : 'B').join('')
        return { width: el.videoWidth, height: el.videoHeight, corners }
      })).toEqual({ width, height, corners })
    }
  } finally { await receiver.close() }
})

test('participant state updates keep the receiving video playing', async ({ browser }, testInfo) => {
  const contexts = await Promise.all([0, 1].map(() => browser.newContext({ permissions: ['camera', 'microphone'] })))
  try {
    const [sender, receiver] = await Promise.all(contexts.map(context => context.newPage()))
    await sender.goto('/')
    await sender.getByRole('button', { name: 'Join', exact: true }).click()
    await sender.getByRole('button', { name: 'Start Meeting', exact: true }).click()
    await expect(sender.getByText('(You)')).toBeVisible()
    await receiver.goto(sender.url())
    await receiver.getByRole('button', { name: 'Join Meeting', exact: true }).click()
    await expect(receiver.getByTestId('video-tile')).toHaveCount(2)
    await sender.getByTitle('Turn on camera').click()
    const video = receiver.locator('video').filter({ visible: true })
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.getVideoPlaybackQuality().totalVideoFrames)).toBeGreaterThan(10)
    await video.evaluate((element: HTMLVideoElement) => {
      const observation = (window as any).__PLAYBACK = { emptied: 0, metadata: 0, element, stream: element.srcObject }
      element.addEventListener('emptied', () => { observation.emptied++ })
      element.addEventListener('loadedmetadata', () => { observation.metadata++ })
    })
    // Remote microphone state and the periodic hello use the same participant
    // update path. Neither changes this video element's existing MediaStream.
    for (const enabled of [true, false]) {
      await sender.getByTitle(enabled ? 'Unmute microphone' : 'Mute microphone', { exact: false }).click()
      await expect.poll(() => receiver.evaluate(() => [...(window as any).__DEBUG_PARTICIPANTS.values()][0]?.audioEnabled)).toBe(enabled)
    }
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.getVideoPlaybackQuality().totalVideoFrames)).toBeGreaterThan(30)
    expect(await video.evaluate(element => {
      const observation = (window as any).__PLAYBACK
      return { emptied: observation.emptied, metadata: observation.metadata, sameElement: element === observation.element, sameStream: (element as HTMLVideoElement).srcObject === observation.stream }
    })).toEqual({ emptied: 0, metadata: 0, sameElement: true, sameStream: true })
    // Sustain playback through several five-second hello exchanges and a
    // fifteen-second room presence announcement, without arbitrary sleeps.
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.getVideoPlaybackQuality().totalVideoFrames), { timeout: 25000 }).toBeGreaterThan(480)
    expect(await receiver.evaluate(() => {
      const { emptied, metadata } = (window as any).__PLAYBACK
      return { emptied, metadata }
    })).toEqual({ emptied: 0, metadata: 0 })
    await receiver.screenshot({ path: testInfo.outputPath('continuous-video.png') })
  } finally { await Promise.all(contexts.map(context => context.close())) }
})
