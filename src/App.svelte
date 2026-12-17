<script lang="ts">
  import { onMount } from 'svelte'
  import LoginForm from './components/LoginForm.svelte'
  import CreateMeeting from './components/CreateMeeting.svelte'
  import JoinMeeting from './components/JoinMeeting.svelte'
  import Avatar from './components/Avatar.svelte'
  import Name from './components/Name.svelte'
  import ProfileSettings, { type SettingsProfile } from '@iris/svelte-ui/ProfileSettings.svelte'
  import { copyToClipboard } from '@iris/svelte-ui/clipboard'
  import { coolName } from '@iris/svelte-ui/profile'
  import { nip19 } from 'nostr-tools'
  import {
    identity,
    autoLogin,
    getLocalProfileNsec,
    listSavedLocalAccounts,
    loginWithSharedAccount,
    logout,
    removeLocalAccount,
    removeSharedAccount,
    switchToLocalAccount,
    type SavedLocalAccount,
  } from './lib/identity'
  import {
    getSharedLoginBackupUrl,
    getSharedLoginOrigin,
    isSharedLoginEnabled,
    sharedLogin,
    type SharedLoginAccount,
  } from './lib/sharedLogin'
  import { parseMeetingFromHash, currentMeeting, leaveMeeting, type Meeting } from './lib/meeting'

  type View = 'login' | 'home' | 'meeting'

  let view: View = 'login'
  let initializing = true
  let updateAvailable = false
  let logoutDialog: HTMLDialogElement
  let settingsDialog: HTMLDialogElement
  let removeDialog: HTMLDialogElement
  let showSettings = false
  let showAddAccount = false
  let showUserMenu = false
  let sharedAccounts: SharedLoginAccount[] = []
  let savedLocalAccounts: SavedLocalAccount[] = []
  let pendingRemoveProfile: { pubkey: string; kind: 'shared' | 'local'; name: string } | null = null
  let removeError = ''
  let removing = false
  let meetingRoomPromise: Promise<typeof import('./components/MeetingRoom.svelte')> | null = null
  function loadMeetingRoom() {
    return meetingRoomPromise ??= import('./components/MeetingRoom.svelte').catch(error => {
      meetingRoomPromise = null
      throw error
    })
  }
  $: profileEntries = (() => {
    const byPubkey = new Map<string, { profile: SettingsProfile; kind: 'shared' | 'local' }>()
    if ($identity) {
      const kind: 'shared' | 'local' = $identity.isSharedLogin ? 'shared' : 'local'
      byPubkey.set($identity.pubkey, {
        kind,
        profile: {
          id: $identity.pubkey,
          publicKey: nip19.npubEncode($identity.pubkey),
          name: $identity.displayName ?? undefined,
          badge: kind === 'shared' ? 'Iris Login' : 'Local',
        },
      })
    }
    for (const shared of sharedAccounts) {
      if (byPubkey.has(shared.pubkey)) continue
      byPubkey.set(shared.pubkey, {
        kind: 'shared',
        profile: {
          id: shared.pubkey,
          publicKey: shared.npub,
          name: shared.name ?? undefined,
          badge: 'Iris Login',
        },
      })
    }
    for (const local of savedLocalAccounts) {
      if (byPubkey.has(local.pubkey)) continue
      byPubkey.set(local.pubkey, {
        kind: 'local',
        profile: {
          id: local.pubkey,
          publicKey: local.npub,
          name: local.displayName ?? undefined,
          badge: 'Local',
        },
      })
    }
    return [...byPubkey.values()]
  })()
  $: profiles = profileEntries.map(entry => entry.profile)
  const meetIconUrl = `${import.meta.env.BASE_URL}iris-meet-icon.svg`

  // Refresh idle pages when a release activates. In a room, let the attendee
  // choose when to reload so an update cannot unexpectedly end their call.
  $: if (updateAvailable && !initializing && view !== 'meeting') window.location.reload()

  function toggleUserMenu() {
    showUserMenu = !showUserMenu
  }

  function closeUserMenu() {
    showUserMenu = false
  }

  async function refreshAvailableProfiles() {
    savedLocalAccounts = listSavedLocalAccounts()
    if (!isSharedLoginEnabled()) {
      sharedAccounts = []
      return
    }
    try {
      const session = await sharedLogin.getSession({ timeoutMs: 3_500 })
      sharedAccounts = session.accounts
    } catch {
      // Keep last known list if bridge is temporarily unreachable.
    }
  }

  function openSettings() {
    showSettings = true
    showAddAccount = false
    removeError = ''
    settingsDialog.showModal()
    closeUserMenu()
    void refreshAvailableProfiles()
  }

  async function handleSwitchProfile(pubkey: string) {
    const entry = profileEntries.find(item => item.profile.id === pubkey)
    if (!entry) throw new Error('Profile not found.')
    if (entry.kind === 'shared') {
      const shared = sharedAccounts.find(item => item.pubkey === pubkey)
      await loginWithSharedAccount(pubkey, shared?.name ?? null)
    } else {
      const ok = await switchToLocalAccount(pubkey)
      if (!ok) throw new Error('Could not switch to local profile.')
    }
    showAddAccount = false
    await refreshAvailableProfiles()
  }

  function confirmRemoveProfile(pubkey: string) {
    const entry = profileEntries.find(item => item.profile.id === pubkey)
    if (!entry) return
    removeError = ''
    pendingRemoveProfile = {
      pubkey,
      kind: entry.kind,
      name: entry.profile.name?.trim() || coolName(pubkey),
    }
    removeDialog.showModal()
  }

  async function handleConfirmRemoveProfile() {
    if (!pendingRemoveProfile || removing) return
    removing = true
    removeError = ''
    const target = pendingRemoveProfile
    try {
      const ok = target.kind === 'shared'
        ? await removeSharedAccount(target.pubkey)
        : removeLocalAccount(target.pubkey)
      if (!ok) {
        removeError = 'Could not remove this profile.'
        return
      }
      removeDialog.close()
      pendingRemoveProfile = null
      await refreshAvailableProfiles()
      if (!$identity) {
        settingsDialog.close()
        leaveMeeting()
        view = 'login'
      }
    } catch {
      removeError = 'Could not remove this profile.'
    } finally {
      removing = false
    }
  }

  function confirmProfileSignOut(pubkey: string) {
    if ($identity?.pubkey === pubkey) logoutDialog.showModal()
  }

  async function copyProfileSecretKey(pubkey: string) {
    if (await copyToClipboard(getLocalProfileNsec(pubkey)) !== 'copied') {
      throw new Error('Could not copy the private key.')
    }
  }

  onMount(() => {
    if (!('serviceWorker' in navigator)) return
    let controller = navigator.serviceWorker.controller
    const onControllerChange = () => {
      const next = navigator.serviceWorker.controller
      if (controller && next && next !== controller) updateAvailable = true
      controller = next
    }
    const checkForUpdate = () => {
      if (document.visibilityState === 'visible') {
        void navigator.serviceWorker.getRegistration().then(registration => registration?.update()).catch(() => {})
      }
    }
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)
    document.addEventListener('visibilitychange', checkForUpdate)
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
      document.removeEventListener('visibilitychange', checkForUpdate)
    }
  })

  onMount(async () => {
    // Check for meeting in URL hash and preload the meeting bundle in parallel.
    const hashMeeting = parseMeetingFromHash()
    if (hashMeeting) void loadMeetingRoom().catch(() => {})

    const loggedIn = await autoLogin()
    view = loggedIn ? (hashMeeting ? 'meeting' : 'home') : 'login'
    initializing = false
  })

  function handleLogin() {
    // Check if there's a meeting waiting to join
    if ($currentMeeting) {
      view = 'meeting'
    } else {
      view = 'home'
    }
  }

  function handleJoinMeeting(event: CustomEvent<{ meeting: Meeting }>) {
    currentMeeting.set(event.detail.meeting)
    // Update URL hash
    history.replaceState(null, '', `#${event.detail.meeting.privkeyHex}`)
    view = 'meeting'
  }

  function handleLeaveMeeting() {
    leaveMeeting()
    view = 'home'
  }

  function handleHomeClick() {
    leaveMeeting()
    view = 'home'
  }

  function handleLogout() {
    logoutDialog.close()
    settingsDialog.close()
    closeUserMenu()
    logout()
    leaveMeeting()
    view = 'login'
  }
</script>

<main class="min-h-screen bg-[#121212] text-white">
  {#if updateAvailable && view === 'meeting'}
    <div role="status" class="fixed top-4 left-1/2 -translate-x-1/2 z-50 flex w-max max-w-[calc(100vw-2rem)] flex-wrap items-center justify-center gap-3 rounded-lg bg-surface-light px-4 py-3 text-sm shadow-lg">
      <span>A new version of Meet is ready.</span>
      <button class="btn-secondary whitespace-nowrap" on:click={() => window.location.reload()}>Reload to update</button>
    </div>
  {/if}
  {#if initializing}
    <div class="min-h-screen flex items-center justify-center">
      <div class="text-center">
        <div class="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
        <p class="text-gray-400">Loading...</p>
      </div>
    </div>
  {:else if view === 'login'}
    <div class="min-h-screen flex flex-col items-center justify-center p-4">
      <div class="mb-8 text-center flex flex-col items-center select-none">
        <img src={meetIconUrl} alt="Iris Meet" class="w-16 h-16 mb-4 shrink-0" draggable="false" />
        <h1 class="text-4xl font-semibold leading-none">Meet</h1>
      </div>
      <LoginForm on:login={handleLogin} />
    </div>
  {:else if view === 'home'}
    <div class="min-h-screen flex flex-col">
      <!-- Header -->
      <header class="h-16 px-4 flex items-center justify-between border-b border-surface-lighter">
        <button
          class="inline-flex items-center gap-2 select-none bg-transparent border-none p-0 cursor-pointer hover:opacity-80 transition-opacity"
          type="button"
          on:click={handleHomeClick}
          aria-label="Go to home"
        >
          <img src={meetIconUrl} alt="Iris Meet" class="w-8 h-8 shrink-0" draggable="false" />
          <h1 class="text-xl font-semibold leading-none">Meet</h1>
        </button>
        <div class="flex items-center gap-2">
          <button type="button" class="btn-ghost" on:click={openSettings} aria-label="Settings">
            <span class="i-carbon-settings" aria-hidden="true"></span>
            <span class="hidden sm:inline">Settings</span>
          </button>
          <div class="relative">
            <button
              class="flex items-center gap-2 cursor-pointer bg-transparent border-none p-0"
              aria-label="Profile menu"
              aria-expanded={showUserMenu}
              on:click={toggleUserMenu}
            >
              <Avatar pubkey={$identity?.pubkey || ''} size={32} />
              <span class="text-sm text-gray-300 hidden sm:block"><Name pubkey={$identity?.pubkey || ''} /></span>
              <span class="i-carbon-chevron-down text-gray-400 text-xs"></span>
            </button>

            {#if showUserMenu}
              <div
                class="absolute right-0 top-full mt-1 w-48 bg-surface border border-surface-lighter rounded-lg shadow-xl z-50"
              >
                <button
                  class="btn-ghost w-full text-left text-sm flex items-center gap-2"
                  on:click={() => logoutDialog.showModal()}
                >
                  <span class="i-carbon-logout"></span>
                  Logout
                </button>
              </div>
            {/if}
          </div>
        </div>
      </header>

      {#if showUserMenu}
        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
        <div
          class="fixed inset-0 z-40"
          on:click={closeUserMenu}
        ></div>
      {/if}

      <dialog bind:this={settingsDialog} on:close={() => { showSettings = false; showAddAccount = false }} aria-labelledby="settings-title" class="m-auto w-11/12 max-w-lg rounded-xl bg-surface p-5 text-white backdrop:bg-black/60" style="--iris-settings-surface: #2d2d2d">
        <div class="mb-3 flex items-center justify-between gap-3">
          <h2 id="settings-title" class="text-lg font-semibold">Settings</h2>
          <form method="dialog">
            <button class="btn-secondary">Close</button>
          </form>
        </div>
        {#if showSettings}
          <ProfileSettings
            {profiles}
            activeProfileId={$identity?.pubkey ?? null}
            onSignOut={confirmProfileSignOut}
            onSwitchProfile={handleSwitchProfile}
            onRemoveProfile={confirmRemoveProfile}
            onCopySecretKey={$identity?.canCopySecretKey ? copyProfileSecretKey : undefined}
          >
            {#snippet profileName(profile)}<Name pubkey={profile.id} />{/snippet}
            {#snippet profileAvatar(profile)}<Avatar pubkey={profile.id} size={36} />{/snippet}
            <div class="mt-3 space-y-2">
              {#if $identity?.isSharedLogin}
                <a
                  href={getSharedLoginBackupUrl(nip19.npubEncode($identity.pubkey), getSharedLoginOrigin())}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn-secondary w-full inline-flex items-center justify-center"
                >
                  Back up on login.iris.to
                </a>
              {/if}
              <button
                type="button"
                class="btn-secondary w-full"
                on:click={() => { showAddAccount = !showAddAccount }}
              >
                {showAddAccount ? 'Hide add profile' : 'Add another profile'}
              </button>
            </div>
          </ProfileSettings>
          {#if showAddAccount}
            <div class="mt-4 border-t border-surface-lighter pt-4">
              <LoginForm on:login={() => { showAddAccount = false; void refreshAvailableProfiles() }} />
            </div>
          {/if}
        {/if}
      </dialog>

      <dialog bind:this={removeDialog} on:close={() => { pendingRemoveProfile = null; removeError = '' }} aria-labelledby="remove-profile-title" class="m-auto max-w-sm rounded-xl bg-surface p-5 text-white backdrop:bg-black/60">
        <h2 id="remove-profile-title" class="text-lg font-semibold">Remove profile?</h2>
        {#if pendingRemoveProfile}
          <p class="mt-2 text-sm text-gray-300">
            {pendingRemoveProfile.kind === 'shared'
              ? `Remove ${pendingRemoveProfile.name} from Iris Login across Iris apps?`
              : `Remove ${pendingRemoveProfile.name} from this browser?`}
          </p>
        {/if}
        {#if removeError}
          <p class="mt-2 text-sm text-red-400" role="alert">{removeError}</p>
        {/if}
        <div class="mt-5 flex justify-end gap-2">
          <button type="button" class="btn-secondary" disabled={removing} on:click={() => removeDialog.close()}>Cancel</button>
          <button type="button" class="btn-danger" disabled={removing} on:click={handleConfirmRemoveProfile}>{removing ? 'Removing…' : 'Remove'}</button>
        </div>
      </dialog>

      <dialog bind:this={logoutDialog} aria-labelledby="logout-title" class="m-auto max-w-sm rounded-xl bg-surface p-5 text-white backdrop:bg-black/60">
        <h2 id="logout-title" class="text-lg font-semibold">Log out?</h2>
        <p class="mt-2 text-sm text-gray-300">This will sign you out of Meet on this device.</p>
        {#if $identity?.canCopySecretKey}
          <p class="mt-2 text-sm text-gray-300">Save your private key from Settings if you want to keep using this profile. Signing out removes the key from this browser.</p>
        {/if}
        <div class="mt-5 flex justify-end gap-2">
          <button class="btn-secondary" on:click={() => logoutDialog.close()}>Cancel</button>
          <button class="btn-danger" on:click={handleLogout}>Log out</button>
        </div>
      </dialog>

      <!-- Main content -->
      <div class="flex-1 flex items-center justify-center p-4">
        <div class="w-full max-w-3xl space-y-6">
          <div class="grid md:grid-cols-2 gap-6">
            <CreateMeeting on:join={handleJoinMeeting} />
            <JoinMeeting on:join={handleJoinMeeting} />
          </div>
        </div>
      </div>

      <!-- Footer -->
      <footer class="py-4 text-center">
        <a
          href="https://git.iris.to/#/npub1xdhnr9mrv47kkrn95k6cwecearydeh8e895990n3acntwvmgk2dsdeeycm/iris-meet"
          target="_blank"
          rel="noopener noreferrer"
          class="text-sm text-gray-500 hover:text-gray-400"
        >
          Source
        </a>
      </footer>
    </div>
  {:else if view === 'meeting' && $currentMeeting}
    {#await loadMeetingRoom()}
      <div class="fixed inset-0 bg-surface-dark flex items-center justify-center">
        <div class="text-center">
          <div class="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p class="text-gray-400">Joining meeting...</p>
        </div>
      </div>
    {:then { default: MeetingRoom }}
      <MeetingRoom meeting={$currentMeeting} on:leave={handleLeaveMeeting} />
    {:catch}
      <div class="fixed inset-0 bg-surface-dark flex items-center justify-center">
        <div class="text-center max-w-md p-6">
          <h2 class="text-xl font-bold text-white mb-2">Failed to Join</h2>
          <p class="text-gray-400 mb-4">Could not load the meeting room.</p>
          <button class="btn-secondary" on:click={handleLeaveMeeting}>Go Back</button>
        </div>
      </div>
    {/await}
  {/if}
</main>
