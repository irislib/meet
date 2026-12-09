<script lang="ts">
  import { onDestroy, createEventDispatcher } from 'svelte'
  import Avatar from './Avatar.svelte'
  import Name from './Name.svelte'
  import { localMedia, type ConnectionState } from '../lib/meetingSession'

  export let stream: MediaStream | null = null
  export let pubkey: string = ''
  export let muted: boolean = false
  export let mirrored: boolean = false
  export let audioEnabled: boolean = true
  export let videoEnabled: boolean = true
  export let isLocal: boolean = false
  export let isScreenShare: boolean = false
  export let connectionState: ConnectionState = 'connected'

  const dispatch = createEventDispatcher<{ click: { pubkey: string } }>()

  let videoElement: HTMLVideoElement
  let appliedSinkId: string | null = null
  let appliedSinkElement: HTMLVideoElement | null = null
  let boundStream: MediaStream | null = null
  let autoplayMuted = false

  function handleClick() {
    dispatch('click', { pubkey })
  }

  function clearUnlockListeners() {
    window.removeEventListener('pointerdown', handleUserUnlock)
    window.removeEventListener('keydown', handleUserUnlock)
  }

  function handleUserUnlock() {
    clearUnlockListeners()
    autoplayMuted = false
    if (videoElement && !muted) {
      videoElement.muted = false
      void videoElement.play().catch(() => {})
    }
  }

  function ensurePlaying(el: HTMLVideoElement) {
    el.muted = muted || autoplayMuted
    const playPromise = el.play?.()
    if (!playPromise || typeof playPromise.catch !== 'function') return
    void playPromise.catch((err: unknown) => {
      if (el !== videoElement) return
      if (!muted && !autoplayMuted && err instanceof DOMException && err.name === 'NotAllowedError') {
        autoplayMuted = true
        el.muted = true
        void el.play().catch(() => {})
        window.addEventListener('pointerdown', handleUserUnlock, { once: true })
        window.addEventListener('keydown', handleUserUnlock, { once: true })
      }
    })
  }

  function handleStreamTrackAdded() {
    if (videoElement && videoElement.paused) ensurePlaying(videoElement)
  }

  // Participant heartbeats update props without changing the stream. Assigning
  // the same srcObject again still restarts playback and briefly blanks video.
  $: if (videoElement && videoElement.srcObject !== stream) {
    if (boundStream) boundStream.removeEventListener('addtrack', handleStreamTrackAdded)
    boundStream = stream
    videoElement.srcObject = stream
    if (stream) {
      stream.addEventListener('addtrack', handleStreamTrackAdded)
      ensurePlaying(videoElement)
    }
  }

  $: if (videoElement && (videoEnabled || isScreenShare) && stream && videoElement.paused) {
    ensurePlaying(videoElement)
  }

  // Apply audio output device (setSinkId) only when the device or element changes.
  $: sinkId = !isLocal ? $localMedia.audioOutputDeviceId : null
  $: if (videoElement && sinkId && (sinkId !== appliedSinkId || videoElement !== appliedSinkElement)) {
    const el = videoElement as HTMLVideoElement & { setSinkId?: (id: string) => Promise<void> }
    if (typeof el.setSinkId === 'function') {
      appliedSinkId = sinkId
      appliedSinkElement = videoElement
      el.setSinkId(sinkId).catch((err: Error) => {
        appliedSinkId = null
        console.warn('Failed to set audio output device:', err)
      })
    }
  }

  onDestroy(() => {
    clearUnlockListeners()
    if (boundStream) {
      boundStream.removeEventListener('addtrack', handleStreamTrackAdded)
      boundStream = null
    }
    if (videoElement) {
      videoElement.srcObject = null
    }
  })
</script>

<div
  class="relative bg-surface-light rounded-xl overflow-hidden w-full aspect-video cursor-pointer hover:ring-2 hover:ring-primary/50 transition-shadow"
  data-testid="video-tile"
  on:click={handleClick}
  on:keydown={(e) => e.key === 'Enter' && handleClick()}
  role="button"
  tabindex="0"
>
{#if stream}
    <video
      bind:this={videoElement}
      autoplay
      playsinline
      muted={muted || autoplayMuted}
      class="w-full h-full"
      class:hidden={!videoEnabled && !isScreenShare}
      class:object-cover={!isScreenShare}
      class:object-contain={isScreenShare}
      class:mirrored
    ></video>
  {/if}
  {#if !stream || (!videoEnabled && !isScreenShare)}
    <div class="w-full h-full flex items-center justify-center bg-surface">
      <Avatar {pubkey} size={80} />
    </div>
  {/if}

  <!-- Name badge -->
  <div class="absolute bottom-2 left-2 px-2 py-1 bg-black/60 rounded-md text-sm text-white flex items-center gap-2">
    {#if !audioEnabled}
      <span class="i-carbon-microphone-off text-red-500"></span>
    {/if}
    {#if isScreenShare}
      <span class="i-carbon-screen text-primary"></span>
    {/if}
    <Avatar {pubkey} size={20} />
    <Name {pubkey} />
    {#if isLocal}
      <span class="text-xs text-gray-400">(You)</span>
    {/if}
  </div>

  <!-- Video off indicator -->
  {#if !videoEnabled && !isScreenShare}
    <div class="absolute top-2 right-2 p-1 bg-black/60 rounded-md">
      <span class="i-carbon-video-off text-red-500"></span>
    </div>
  {/if}

  <!-- Connection state overlay -->
  {#if !isLocal && connectionState === 'connecting'}
    <div class="absolute inset-0 bg-black/40 flex items-center justify-center">
      <div class="text-center">
        <div class="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
        <span class="text-sm text-white">Connecting...</span>
      </div>
    </div>
  {:else if !isLocal && connectionState === 'failed'}
    <div class="absolute inset-0 bg-black/40 flex items-center justify-center">
      <div class="text-center">
        <span class="i-carbon-warning text-2xl text-red-500 mb-2"></span>
        <span class="text-sm text-white block">Connection failed</span>
      </div>
    </div>
  {/if}
</div>

<style>
  .mirrored {
    transform: scaleX(-1);
  }
</style>
