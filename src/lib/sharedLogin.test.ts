import { afterEach, describe, expect, it, vi } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey, nip19, nip44, type EventTemplate } from 'nostr-tools'
import { bytesToHex } from 'nostr-tools/utils'
import { get } from 'svelte/store'
import {
  applySharedLoginFlag,
  isSharedLoginEnabled as isSharedLoginEnabledCore,
  SHARED_LOGIN_REMOTE_SIGNER_PERMISSIONS,
  SharedLoginUnavailableError,
  type SharedLoginAccount,
  type SharedLoginAccountMethod,
  type SharedLoginClient,
  type SharedLoginRemoteSignerSession,
  type SharedLoginSession,
} from '@iris/identity/sharedLogin'
import type { BrowserSignerSession } from '@iris/identity/browserSigner'

const mockedClientRef: { current: Partial<SharedLoginClient> | null } = { current: null }
const mockedRemoteSessionRef: { current: BrowserSignerSession | null } = { current: null }
const requestBrowserSignerMock = vi.fn(async (_options?: unknown) => mockedRemoteSessionRef.current)

vi.mock('@iris/identity/sharedLogin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@iris/identity/sharedLogin')>()
  return {
    ...actual,
    createSharedLoginClient: vi.fn((options) => {
      if (mockedClientRef.current) {
        return mockedClientRef.current as SharedLoginClient
      }
      return actual.createSharedLoginClient(options)
    }),
  }
})

vi.mock('@iris/identity/browserSigner', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@iris/identity/browserSigner')>()
  return {
    ...actual,
    requestBrowserSigner: (...args: unknown[]) => requestBrowserSignerMock(...args),
  }
})

import {
  autoLogin,
  createSharedIdentity,
  generateNewIdentity,
  getLocalProfileNsec,
  identity,
  listSavedLocalAccounts,
  loginWithNip07,
  loginWithPrivkey,
  loginWithRemoteSigner,
  loginWithSecretKey,
  loginWithSharedAccount,
  logout,
  removeLocalAccount,
  removeSharedAccount,
  saveIdentity,
  switchToLocalAccount,
} from './identity'
import {
  destroySharedLoginClient,
  isSharedLoginEnabled,
  readSharedLoginSelection,
  sharedLogin,
} from './sharedLogin'

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, String(v)) },
    removeItem: (k: string) => { map.delete(k) },
    map,
  }
}

function createFakeSharedClient(
  initialAccounts: Array<{ sk: Uint8Array; name?: string; method?: SharedLoginAccountMethod }>,
): Partial<SharedLoginClient> & {
  setSessionState: (status: 'active' | 'signed_out', activePubkey: string | null, updatedAt: number) => void
  addAccount: (entry: { sk: Uint8Array; name?: string; method?: SharedLoginAccountMethod }, updatedAt?: number) => SharedLoginAccount
} {
  const records: Array<{ sk?: Uint8Array; account: SharedLoginAccount }> = initialAccounts.map(({ sk, name, method }) => {
    const pubkey = getPublicKey(sk)
    return {
      sk,
      account: {
        pubkey,
        npub: nip19.npubEncode(pubkey),
        method: method ?? 'nsec',
        ...(name ? { name } : {}),
        createdAt: Date.now(),
      },
    }
  })

  let status: 'active' | 'signed_out' = records.length > 0 ? 'active' : 'signed_out'
  let activePubkey: string | null = records.at(-1)?.account.pubkey ?? null
  let updatedAt = records.length > 0 ? 1_000 : 0

  const buildSession = (): SharedLoginSession => {
    const accounts = records.map(r => r.account)
    const activeAccount = status === 'active' && activePubkey
      ? accounts.find(a => a.pubkey === activePubkey) ?? null
      : null
    return {
      status: activeAccount ? 'active' : 'signed_out',
      activeAccount,
      accounts,
      updatedAt,
    }
  }

  return {
    origin: 'https://login.iris.to',
    setSessionState(nextStatus, nextActivePubkey, nextUpdatedAt) {
      status = nextStatus
      activePubkey = nextActivePubkey
      updatedAt = nextUpdatedAt
    },
    addAccount({ sk, name, method }, nextUpdatedAt = Date.now()) {
      const pubkey = getPublicKey(sk)
      const account: SharedLoginAccount = {
        pubkey,
        npub: nip19.npubEncode(pubkey),
        method: method ?? 'nsec',
        ...(name ? { name } : {}),
        createdAt: nextUpdatedAt,
      }
      records.push({ sk, account })
      status = 'active'
      activePubkey = pubkey
      updatedAt = Math.max(updatedAt + 1, nextUpdatedAt)
      return account
    },
    getSession: vi.fn(async () => buildSession()),
    listAccounts: vi.fn(async () => records.map(r => r.account)),
    createAccount: vi.fn(async (opts?: { name?: string }) => {
      const sk = generateSecretKey()
      const pubkey = getPublicKey(sk)
      const account: SharedLoginAccount = {
        pubkey,
        npub: nip19.npubEncode(pubkey),
        method: 'nsec',
        ...(opts?.name ? { name: opts.name } : {}),
        createdAt: Date.now(),
      }
      records.push({ sk, account })
      status = 'active'
      activePubkey = pubkey
      updatedAt = Math.max(updatedAt + 1, Date.now())
      return account
    }),
    importNsec: vi.fn(async (rawSecret: string, opts?: { name?: string }) => {
      const decoded = nip19.decode(rawSecret)
      if (decoded.type !== 'nsec') throw new Error('Invalid nsec')
      const sk = decoded.data
      const pubkey = getPublicKey(sk)
      const account: SharedLoginAccount = {
        pubkey,
        npub: nip19.npubEncode(pubkey),
        method: 'nsec',
        ...(opts?.name ? { name: opts.name } : {}),
        createdAt: Date.now(),
      }
      records.push({ sk, account })
      status = 'active'
      activePubkey = pubkey
      updatedAt = Math.max(updatedAt + 1, Date.now())
      return account
    }),
    importRemoteSignerSession: vi.fn(async (session: SharedLoginRemoteSignerSession, opts?: { name?: string }) => {
      const pubkey = session.pubkey.toLowerCase()
      const account: SharedLoginAccount = {
        pubkey,
        npub: nip19.npubEncode(pubkey),
        method: 'nip46',
        ...(opts?.name ? { name: opts.name } : {}),
        createdAt: Date.now(),
      }
      records.push({ account })
      status = 'active'
      activePubkey = pubkey
      updatedAt = Math.max(updatedAt + 1, Date.now())
      return account
    }),
    registerExtensionAccount: vi.fn(async (input: string | { pubkey: string; name?: string }, opts?: { name?: string }) => {
      const pubkey = (typeof input === 'string' ? input : input.pubkey).toLowerCase()
      const name = opts?.name ?? (typeof input === 'object' ? input.name : undefined)
      const account: SharedLoginAccount = {
        pubkey,
        npub: nip19.npubEncode(pubkey),
        method: 'extension',
        ...(name ? { name } : {}),
        createdAt: Date.now(),
      }
      records.push({ account })
      status = 'active'
      activePubkey = pubkey
      updatedAt = Math.max(updatedAt + 1, Date.now())
      return account
    }),
    setActiveAccount: vi.fn(async (pubkey: string) => {
      status = 'active'
      activePubkey = pubkey.toLowerCase()
      updatedAt = Math.max(updatedAt + 1, Date.now())
      return buildSession()
    }),
    removeAccount: vi.fn(async (pubkey: string) => {
      const normalized = pubkey.toLowerCase()
      const idx = records.findIndex(r => r.account.pubkey === normalized)
      if (idx < 0) return { removed: false, session: buildSession() }
      records.splice(idx, 1)
      if (activePubkey === normalized) {
        activePubkey = records.at(-1)?.account.pubkey ?? null
        status = activePubkey ? 'active' : 'signed_out'
      }
      updatedAt = Math.max(updatedAt + 1, Date.now())
      return { removed: true, session: buildSession() }
    }),
    signOut: vi.fn(async () => {
      status = 'signed_out'
      activePubkey = null
      updatedAt = Math.max(updatedAt + 1, Date.now())
      return buildSession()
    }),
    getPublicKey: vi.fn(async (expected: string) => {
      const found = records.find(r => r.account.pubkey === expected.toLowerCase())
      if (!found) throw new Error('Account not found')
      return found.account.pubkey
    }),
    createEventSigner: vi.fn((expected: string) => {
      const found = records.find(r => r.account.pubkey === expected.toLowerCase())
      if (!found) throw new Error('Account not found')
      return {
        method: 'custom' as const,
        getPublicKey: async () => found.account.pubkey,
        signEvent: async (draft: EventTemplate) => {
          if (!found.sk) throw new Error('Mock signer has no sk')
          return finalizeEvent(draft, found.sk)
        },
        nip44Encrypt: async (peer: string, text: string) => {
          if (!found.sk) throw new Error('Mock signer has no sk')
          return nip44.v2.encrypt(text, nip44.v2.utils.getConversationKey(found.sk, peer))
        },
        nip44Decrypt: async (peer: string, text: string) => {
          if (!found.sk) throw new Error('Mock signer has no sk')
          return nip44.v2.decrypt(text, nip44.v2.utils.getConversationKey(found.sk, peer))
        },
      }
    }),
    destroy: vi.fn(),
  }
}

function stubMeetOrigin(storage: ReturnType<typeof createMemoryStorage>, extraWindow: Record<string, unknown> = {}) {
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('window', {
    location: { origin: 'https://meet.iris.to', href: 'https://meet.iris.to/' },
    history: { state: null, replaceState: vi.fn() },
    ...extraWindow,
  })
}

afterEach(() => {
  mockedClientRef.current = null
  mockedRemoteSessionRef.current = null
  requestBrowserSignerMock.mockClear()
  destroySharedLoginClient()
  identity.set(null)
  vi.unstubAllGlobals()
})

describe('iris-meet shared login', () => {
  it('enables by default on https://meet.iris.to and stays off on non-iris origins unless ?irisLogin=1', () => {
    const storage = createMemoryStorage()
    expect(isSharedLoginEnabledCore(storage, { origin: 'https://meet.iris.to' })).toBe(true)
    expect(isSharedLoginEnabledCore(storage, { origin: 'http://localhost:5173' })).toBe(false)
    expect(isSharedLoginEnabledCore(storage, { origin: 'http://127.0.0.1:4173' })).toBe(false)
    expect(isSharedLoginEnabledCore(storage, { origin: 'https://meet.hashtree.cc' })).toBe(false)
    expect(isSharedLoginEnabledCore(storage, { origin: 'htree://npub1example/meet' })).toBe(false)

    expect(applySharedLoginFlag({
      href: 'https://meet.iris.to/?irisLogin=0',
      storage,
      stripParam: false,
    }).enabled).toBe(false)
    expect(isSharedLoginEnabledCore(storage, { origin: 'https://meet.iris.to' })).toBe(false)

    const localStorageOptIn = createMemoryStorage()
    expect(applySharedLoginFlag({
      href: 'http://localhost:5173/?irisLogin=1',
      storage: localStorageOptIn,
      stripParam: false,
    }).enabled).toBe(true)
    expect(isSharedLoginEnabledCore(localStorageOptIn, { origin: 'http://localhost:5173' })).toBe(true)
  })

  it('autoLogin hydrates shared account, preserves per-app choice, propagates global sign-out, and re-activates after re-login', async () => {
    const storage = createMemoryStorage()
    stubMeetOrigin(storage)

    const aliceSk = generateSecretKey()
    const alicePk = getPublicKey(aliceSk)
    const bobSk = generateSecretKey()
    const bobPk = getPublicKey(bobSk)
    const carolSk = generateSecretKey()
    const carolPk = getPublicKey(carolSk)
    const fakeClient = createFakeSharedClient([{ sk: aliceSk, name: 'Alice' }])
    mockedClientRef.current = fakeClient

    expect(isSharedLoginEnabled()).toBe(true)
    expect(await autoLogin()).toBe(true)

    const current = get(identity)
    expect(current?.pubkey).toBe(alicePk)
    expect(current?.isSharedLogin).toBe(true)
    expect(current?.canCopySecretKey).toBe(false)
    expect(getLocalProfileNsec(alicePk)).toBeNull()
    expect(storage.getItem('iris-meet-identity')).toBe(`shared:${alicePk}`)

    // Verify NIP-44 signing works via the shared signer without exposing nsec locally.
    const encrypted = await current!.signer.nip44Encrypt!(bobPk, 'hello meet')
    expect(nip44.v2.decrypt(encrypted, nip44.v2.utils.getConversationKey(bobSk, alicePk))).toBe('hello meet')

    // Another app adds Bob as global active -> Meet reload keeps its per-app choice (Alice).
    fakeClient.addAccount({ sk: bobSk, name: 'Bob' }, Date.now() + 500)
    identity.set(null)
    expect(await autoLogin()).toBe(true)
    expect(get(identity)?.pubkey).toBe(alicePk)
    expect(get(identity)?.isSharedLogin).toBe(true)

    // Global sign-out from another app clears Meet's active shared session on reload.
    fakeClient.setSessionState('signed_out', null, Date.now() + 2_000)
    identity.set(null)
    expect(await autoLogin()).toBe(false)
    expect(get(identity)).toBeNull()
    expect(storage.getItem('iris-meet-identity')).toBeNull()
    expect(readSharedLoginSelection()).toEqual({ kind: 'signed_out' })

    // Re-login on another app as Carol automatically activates Carol on next load.
    fakeClient.addAccount({ sk: carolSk, name: 'Carol' }, Date.now() + 5_000)
    expect(await autoLogin()).toBe(true)
    expect(get(identity)?.pubkey).toBe(carolPk)
    expect(get(identity)?.isSharedLogin).toBe(true)

    // Local logout synchronously persists signed_out and notifies login.iris.to.
    logout()
    expect(get(identity)).toBeNull()
    expect(readSharedLoginSelection()).toEqual({ kind: 'signed_out' })
    expect(fakeClient.signOut).toHaveBeenCalledTimes(1)
    expect(await autoLogin()).toBe(false)
    expect(get(identity)).toBeNull()
  })

  it('autoLogin preserves existing local non-shared privkey even on global sign-out', async () => {
    const storage = createMemoryStorage()
    stubMeetOrigin(storage)

    const aliceSk = generateSecretKey()
    const fakeClient = createFakeSharedClient([{ sk: aliceSk, name: 'Alice' }])
    fakeClient.setSessionState('signed_out', null, Date.now() + 5_000)
    mockedClientRef.current = fakeClient

    const local = generateNewIdentity()
    saveIdentity(local.privkey)
    sharedLogin.selectLocalAccount(local.pubkey)

    expect(await autoLogin()).toBe(true)
    expect(get(identity)?.pubkey).toBe(local.pubkey)
    expect(get(identity)?.isSharedLogin).toBe(false)
    expect(get(identity)?.canCopySecretKey).toBe(true)
    expect(fakeClient.getSession).not.toHaveBeenCalled()

    await createSharedIdentity('New Shared User')
    expect(fakeClient.createAccount).toHaveBeenCalledWith({ name: 'New Shared User' })
    expect(get(identity)?.isSharedLogin).toBe(true)
    expect(get(identity)?.canCopySecretKey).toBe(false)
  })

  it('imports privkey, remote signer, and NIP-07 extension into shared login and falls back locally when bridge is unavailable', async () => {
    const storage = createMemoryStorage()
    const extSk = generateSecretKey()
    const extPk = getPublicKey(extSk)
    stubMeetOrigin(storage, {
      nostr: {
        getPublicKey: async () => extPk,
        signEvent: async (draft: EventTemplate) => finalizeEvent(draft, extSk),
      },
    })

    const fakeClient = createFakeSharedClient([])
    mockedClientRef.current = fakeClient

    // 1. Privkey sign-in imports into shared login and keeps nsec out of localStorage.
    const imported = generateNewIdentity()
    await loginWithPrivkey(imported.privkey, 'Imported User')
    expect(fakeClient.importNsec).toHaveBeenCalledWith(imported.nsec, { name: 'Imported User' })
    expect(get(identity)?.pubkey).toBe(imported.pubkey)
    expect(get(identity)?.isSharedLogin).toBe(true)
    expect(get(identity)?.canCopySecretKey).toBe(false)
    expect(storage.getItem('iris-meet-identity')).toBe(`shared:${imported.pubkey}`)

    // 2. Remote signer requests SHARED_LOGIN_REMOTE_SIGNER_PERMISSIONS and imports into shared login.
    const remoteSk = generateSecretKey()
    const remotePk = getPublicKey(remoteSk)
    const clientKey = bytesToHex(generateSecretKey())
    const remoteSession: BrowserSignerSession = {
      pubkey: remotePk,
      connection: `bunker://${remotePk}?relay=wss://relay.example.com`,
      clientKey,
    }
    mockedRemoteSessionRef.current = remoteSession
    expect(await loginWithRemoteSigner('Remote User')).toBe(true)
    expect(requestBrowserSignerMock).toHaveBeenCalledWith({
      name: 'Iris Meet',
      permissions: SHARED_LOGIN_REMOTE_SIGNER_PERMISSIONS,
    })
    expect(fakeClient.importRemoteSignerSession).toHaveBeenCalledWith(remoteSession, { name: 'Remote User' })
    expect(get(identity)?.pubkey).toBe(remotePk)
    expect(get(identity)?.isSharedLogin).toBe(true)
    expect(storage.getItem('iris-meet-identity')).toBe(`shared:${remotePk}`)

    // 3. NIP-07 extension registers as shared extension account.
    await loginWithNip07('Ext User')
    expect(fakeClient.registerExtensionAccount).toHaveBeenCalledWith(
      { pubkey: extPk, name: 'Ext User' },
      { name: 'Ext User' },
    )
    expect(get(identity)?.pubkey).toBe(extPk)
    expect(get(identity)?.isSharedLogin).toBe(true)
    expect(get(identity)?.isNip07).toBe(true)
    expect(storage.getItem('iris-meet-identity')).toBe(`shared:${extPk}`)

    // 4. Bridge unavailable falls back cleanly to local storage for privkey, remote signer, and extension.
    destroySharedLoginClient()
    mockedClientRef.current = {
      origin: 'https://login.iris.to',
      importNsec: vi.fn(async () => { throw new SharedLoginUnavailableError() }),
      importRemoteSignerSession: vi.fn(async () => { throw new SharedLoginUnavailableError() }),
      registerExtensionAccount: vi.fn(async () => { throw new SharedLoginUnavailableError() }),
      destroy: vi.fn(),
    }

    const fallback = generateNewIdentity()
    await loginWithPrivkey(fallback.privkey, 'Local Fallback')
    expect(get(identity)?.pubkey).toBe(fallback.pubkey)
    expect(get(identity)?.isSharedLogin).toBe(false)
    expect(get(identity)?.canCopySecretKey).toBe(true)
    expect(storage.getItem('iris-meet-identity')).toBe(fallback.privkey)

    expect(await loginWithRemoteSigner('Local Remote')).toBe(true)
    expect(get(identity)?.pubkey).toBe(remotePk)
    expect(get(identity)?.isSharedLogin).toBe(false)
    expect(storage.getItem('iris-meet-identity')).toBe(JSON.stringify(remoteSession))

    await loginWithNip07('Local Ext')
    expect(get(identity)?.pubkey).toBe(extPk)
    expect(get(identity)?.isSharedLogin).toBe(false)
    expect(get(identity)?.isNip07).toBe(true)
    expect(storage.getItem('iris-meet-identity')).toBe('nip07')
  })

  it('autoLogin keeps cached shared:<pubkey> session when bridge is unavailable on reload', async () => {
    const storage = createMemoryStorage()
    stubMeetOrigin(storage)

    const aliceSk = generateSecretKey()
    const alicePk = getPublicKey(aliceSk)
    const fakeClient = createFakeSharedClient([{ sk: aliceSk, name: 'Alice' }])
    mockedClientRef.current = fakeClient

    expect(await autoLogin()).toBe(true)
    expect(get(identity)?.pubkey).toBe(alicePk)
    expect(storage.getItem('iris-meet-identity')).toBe(`shared:${alicePk}`)

    // Reload when bridge is temporarily unavailable: cached shared session must stay active.
    identity.set(null)
    destroySharedLoginClient()
    mockedClientRef.current = {
      origin: 'https://login.iris.to',
      getSession: vi.fn(async () => { throw new SharedLoginUnavailableError('Bridge unavailable') }),
      createEventSigner: vi.fn((expected: string) => ({
        method: 'custom' as const,
        getPublicKey: async () => expected,
        signEvent: async (draft: EventTemplate) => finalizeEvent(draft, aliceSk),
        nip44Encrypt: async () => 'enc',
        nip44Decrypt: async () => 'dec',
      })),
      destroy: vi.fn(),
    }

    expect(await autoLogin()).toBe(true)
    expect(get(identity)?.pubkey).toBe(alicePk)
    expect(get(identity)?.isSharedLogin).toBe(true)
    expect(get(identity)?.displayName).toBe('Alice')
  })

  it('preserves local privkey when switching to shared account, supports nsec login, localOnly logout, and removeAccount', async () => {
    const storage = createMemoryStorage()
    stubMeetOrigin(storage)

    const aliceSk = generateSecretKey()
    const alicePk = getPublicKey(aliceSk)
    const fakeClient = createFakeSharedClient([{ sk: aliceSk, name: 'Alice' }])
    mockedClientRef.current = fakeClient

    // Start with an existing local privkey in iris-meet-identity.
    const local = generateNewIdentity()
    saveIdentity(local.privkey)
    sharedLogin.selectLocalAccount(local.pubkey)
    expect(await autoLogin()).toBe(true)
    expect(get(identity)?.pubkey).toBe(local.pubkey)
    expect(get(identity)?.isSharedLogin).toBe(false)

    // Activate shared account -> local privkey must remain preserved and switchable.
    await loginWithSharedAccount(alicePk, 'Alice')
    expect(get(identity)?.pubkey).toBe(alicePk)
    expect(get(identity)?.isSharedLogin).toBe(true)
    expect(listSavedLocalAccounts().map((a) => a.pubkey)).toContain(local.pubkey)

    // Switch back to preserved local account.
    expect(await switchToLocalAccount(local.pubkey)).toBe(true)
    expect(get(identity)?.pubkey).toBe(local.pubkey)
    expect(get(identity)?.isSharedLogin).toBe(false)
    expect(get(identity)?.canCopySecretKey).toBe(true)
    expect(readSharedLoginSelection()).toEqual({ kind: 'local', pubkey: local.pubkey })

    // Logging out of a local account must pass localOnly: true and NOT sign out login.iris.to globally.
    logout()
    expect(get(identity)).toBeNull()
    expect(readSharedLoginSelection()).toEqual({ kind: 'signed_out' })
    expect(fakeClient.signOut).not.toHaveBeenCalled()

    // Signing in by pasting nsec works cleanly (imports to shared login when bridge is available).
    const pasted = generateNewIdentity()
    await loginWithSecretKey(pasted.nsec, 'Pasted')
    expect(fakeClient.importNsec).toHaveBeenCalledWith(pasted.nsec, { name: 'Pasted' })
    expect(get(identity)?.pubkey).toBe(pasted.pubkey)
    expect(get(identity)?.isSharedLogin).toBe(true)

    // Removing a shared account calls sharedLogin.removeAccount without signing out remaining accounts globally.
    expect(await removeSharedAccount(pasted.pubkey)).toBe(true)
    expect(fakeClient.removeAccount).toHaveBeenCalledWith(pasted.pubkey, expect.anything())
    expect(fakeClient.signOut).not.toHaveBeenCalled()
    expect(get(identity)).toBeNull()

    // Local account removal clears saved local key.
    const secondLocal = generateNewIdentity()
    await loginWithSecretKey(secondLocal.nsec, 'Local 2', { localOnly: true })
    expect(listSavedLocalAccounts().map((a) => a.pubkey)).toContain(secondLocal.pubkey)
    expect(removeLocalAccount(secondLocal.pubkey)).toBe(true)
    expect(listSavedLocalAccounts().map((a) => a.pubkey)).not.toContain(secondLocal.pubkey)
    expect(get(identity)).toBeNull()
    expect(fakeClient.signOut).not.toHaveBeenCalled()
  })
})
