<script lang="ts">
  import { createEventDispatcher, onMount } from 'svelte'
  import { coolName } from '@iris/svelte-ui/profile'
  import {
    createSharedIdentity,
    generateNewIdentity,
    hasNip07,
    listSavedLocalAccounts,
    loginWithNip07,
    loginWithPrivkey,
    loginWithRemoteSigner,
    loginWithSecretKey,
    loginWithSharedAccount,
    switchToLocalAccount,
    type SavedLocalAccount,
  } from '../lib/identity'
  import {
    isSharedLoginEnabled,
    sharedLogin,
    type SharedLoginAccount,
  } from '../lib/sharedLogin'
  import { isInMeeting } from '../lib/meeting'

  const dispatch = createEventDispatcher()

  let displayName = ''
  let secretInput = ''
  let existing = false
  let loading = false
  let error = ''
  let inputEl: HTMLInputElement
  let sharedAccounts: SharedLoginAccount[] = []
  let localAccounts: SavedLocalAccount[] = []

  const supportsNip07 = hasNip07()
  const hasMeetingInUrl = isInMeeting()

  onMount(() => {
    // Autofocus on non-touch devices
    const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0
    if (!isTouchDevice && inputEl) {
      inputEl.focus()
    }
    localAccounts = listSavedLocalAccounts()
    if (isSharedLoginEnabled()) {
      void sharedLogin.getSession({ timeoutMs: 3_500 })
        .then(session => { sharedAccounts = session.accounts })
        .catch(() => {})
    }
  })

  async function handleNip07Login() {
    loading = true
    error = ''
    try {
      await loginWithNip07(displayName || null)
      dispatch('login')
    } catch (e) {
      error = e instanceof Error ? e.message : 'Failed to login with extension'
    } finally {
      loading = false
    }
  }

  async function handleRemoteLogin() {
    loading = true
    error = ''
    try {
      if (await loginWithRemoteSigner(displayName || null)) dispatch('login')
    } catch (e) {
      error = e instanceof Error ? e.message : 'Could not sign in with your signer'
    } finally {
      loading = false
    }
  }

  async function handleSecretKeyLogin() {
    const trimmed = secretInput.trim()
    if (!trimmed || loading) return
    loading = true
    error = ''
    try {
      await loginWithSecretKey(trimmed, displayName || null)
      secretInput = ''
      dispatch('login')
    } catch (e) {
      error = e instanceof Error ? e.message : 'Invalid secret key'
    } finally {
      loading = false
    }
  }

  async function handleSharedAccountLogin(account: SharedLoginAccount) {
    if (loading) return
    loading = true
    error = ''
    try {
      await loginWithSharedAccount(account.pubkey, account.name || displayName.trim() || null)
      dispatch('login')
    } catch (e) {
      error = e instanceof Error ? e.message : 'Failed to sign in with Iris Login'
    } finally {
      loading = false
    }
  }

  async function handleLocalAccountLogin(account: SavedLocalAccount) {
    if (loading) return
    loading = true
    error = ''
    try {
      const ok = await switchToLocalAccount(account.pubkey, account.displayName || displayName.trim() || null)
      if (!ok) {
        error = 'Saved local profile is no longer available'
        localAccounts = listSavedLocalAccounts()
        return
      }
      dispatch('login')
    } catch (e) {
      error = e instanceof Error ? e.message : 'Failed to sign in with local profile'
    } finally {
      loading = false
    }
  }

  async function handleGenerateIdentity() {
    loading = true
    error = ''
    try {
      if (isSharedLoginEnabled() && await createSharedIdentity(displayName || null)) {
        dispatch('login')
        return
      }
      const { privkey } = generateNewIdentity()
      await loginWithPrivkey(privkey, displayName || null, { localOnly: true })
      dispatch('login')
    } catch (e) {
      error = e instanceof Error ? e.message : 'Failed to generate identity'
    } finally {
      loading = false
    }
  }
</script>

<div class="w-full max-w-md mx-auto p-6 bg-surface rounded-2xl shadow-xl">
  <div class="space-y-4">
    <!-- Display name input -->
    <div>
      <label for="displayName" class="block text-sm text-gray-400 mb-1">
        Your name (optional)
      </label>
      <input
        id="displayName"
        type="text"
        bind:this={inputEl}
        bind:value={displayName}
        placeholder="Name"
        class="input-field"
        disabled={loading}
        on:keydown={(e) => e.key === 'Enter' && !existing && handleGenerateIdentity()}
      />
    </div>

    {#if error}
      <div class="p-3 bg-red-900/30 border border-red-700 rounded-lg text-red-400 text-sm">
        {error}
      </div>
    {/if}

    <!-- Login options -->
    <div class="space-y-3 pt-2">
      {#if existing}
        <button class="btn-primary w-full" on:click={handleRemoteLogin} disabled={loading}>Sign in with remote signer</button>
        {#if supportsNip07}
          <button class="btn-secondary w-full" on:click={handleNip07Login} disabled={loading}>Login with Extension</button>
        {/if}
        <form class="space-y-2 pt-1" on:submit|preventDefault={handleSecretKeyLogin}>
          <label for="secretKey" class="block text-sm text-gray-400">
            Secret key (nsec or hex)
          </label>
          <input
            id="secretKey"
            type="password"
            bind:value={secretInput}
            placeholder="nsec1..."
            autocomplete="off"
            spellcheck="false"
            class="input-field"
            disabled={loading}
          />
          <button type="submit" class="btn-secondary w-full" disabled={loading || !secretInput.trim()}>
            Sign in with secret key
          </button>
        </form>
        <button class="btn-ghost w-full" on:click={() => { existing = false; error = ''; secretInput = '' }} disabled={loading}>Back</button>
      {:else}
        {#each sharedAccounts as account (account.pubkey)}
          <button
            class="btn-secondary w-full"
            on:click={() => handleSharedAccountLogin(account)}
            disabled={loading}
          >
            Continue as {account.name || coolName(account.pubkey)}
          </button>
        {/each}
        {#each localAccounts as account (account.pubkey)}
          {#if !sharedAccounts.some((shared) => shared.pubkey === account.pubkey)}
            <button
              class="btn-secondary w-full"
              on:click={() => handleLocalAccountLogin(account)}
              disabled={loading}
            >
              Continue as {account.displayName || coolName(account.pubkey)} (Local)
            </button>
          {/if}
        {/each}
        <button class="btn-primary w-full" on:click={handleGenerateIdentity} disabled={loading}>
          {hasMeetingInUrl ? 'Join Meeting' : 'Join'}
        </button>
        <button class="btn-secondary w-full" on:click={() => { existing = true; error = '' }} disabled={loading}>Already have a profile?</button>
      {/if}
    </div>
  </div>
</div>
