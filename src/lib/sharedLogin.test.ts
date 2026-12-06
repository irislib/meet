import { afterEach, describe, expect, it, vi } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey, nip19, nip44, type EventTemplate } from 'nostr-tools'
import { get } from 'svelte/store'
import {
  applySharedLoginFlag,
  isSharedLoginEnabled as isSharedLoginEnabledCore,
  type SharedLoginAccount,
  type SharedLoginClient,
} from '@iris/identity/sharedLogin'

const mockedClientRef: { current: Partial<SharedLoginClient> | null } = { current: null }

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

import {
  autoLogin,
  createSharedIdentity,
  generateNewIdentity,
  getLocalProfileNsec,
  identity,
  loginWithPrivkey,
  logout,
} from './identity'
import {
  destroySharedLoginClient,
  isSharedLoginEnabled,
  readSharedLoginSelection,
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

function createFakeSharedClient(accounts: Array<{ sk: Uint8Array; name?: string }>): Partial<SharedLoginClient> {
  const records: Array<{ sk: Uint8Array; account: SharedLoginAccount }> = accounts.map(({ sk, name }) => {
    const pubkey = getPublicKey(sk)
    return {
      sk,
      account: {
        pubkey,
        npub: nip19.npubEncode(pubkey),
        ...(name ? { name } : {}),
        createdAt: Date.now(),
      },
    }
  })

  return {
    origin: 'https://login.iris.to',
    listAccounts: vi.fn(async () => records.map(r => r.account)),
    createAccount: vi.fn(async (opts?: { name?: string }) => {
      const sk = generateSecretKey()
      const pubkey = getPublicKey(sk)
      const account: SharedLoginAccount = {
        pubkey,
        npub: nip19.npubEncode(pubkey),
        ...(opts?.name ? { name: opts.name } : {}),
        createdAt: Date.now(),
      }
      records.push({ sk, account })
      return account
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
        signEvent: async (draft: EventTemplate) => finalizeEvent(draft, found.sk),
        nip44Encrypt: async (peer: string, text: string) => nip44.v2.encrypt(text, nip44.v2.utils.getConversationKey(found.sk, peer)),
        nip44Decrypt: async (peer: string, text: string) => nip44.v2.decrypt(text, nip44.v2.utils.getConversationKey(found.sk, peer)),
      }
    }),
    destroy: vi.fn(),
  }
}

afterEach(() => {
  mockedClientRef.current = null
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

  it('autoLogin hydrates shared account on meet.iris.to, respects logout signed_out, and keeps nsec out of localStorage', async () => {
    const storage = createMemoryStorage()
    vi.stubGlobal('localStorage', storage)
    vi.stubGlobal('window', {
      location: { origin: 'https://meet.iris.to', href: 'https://meet.iris.to/' },
      history: { state: null, replaceState: vi.fn() },
    })

    const aliceSk = generateSecretKey()
    const alicePk = getPublicKey(aliceSk)
    const bobSk = generateSecretKey()
    const bobPk = getPublicKey(bobSk)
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

    // Logout persists signed_out so autoLogin does not immediately sign back in.
    logout()
    expect(get(identity)).toBeNull()
    expect(readSharedLoginSelection()).toEqual({ kind: 'signed_out' })
    expect(await autoLogin()).toBe(false)
    expect(get(identity)).toBeNull()
  })

  it('autoLogin respects existing local privkey login and createSharedIdentity delegates to shared login', async () => {
    const storage = createMemoryStorage()
    vi.stubGlobal('localStorage', storage)
    vi.stubGlobal('window', {
      location: { origin: 'https://meet.iris.to', href: 'https://meet.iris.to/' },
      history: { state: null, replaceState: vi.fn() },
    })

    const aliceSk = generateSecretKey()
    const fakeClient = createFakeSharedClient([{ sk: aliceSk, name: 'Alice' }])
    mockedClientRef.current = fakeClient

    const local = generateNewIdentity()
    await loginWithPrivkey(local.privkey, 'Local User')
    expect(readSharedLoginSelection()).toEqual({ kind: 'local', pubkey: local.pubkey })

    identity.set(null)
    expect(await autoLogin()).toBe(true)
    expect(get(identity)?.pubkey).toBe(local.pubkey)
    expect(get(identity)?.isSharedLogin).toBe(false)
    expect(fakeClient.listAccounts).not.toHaveBeenCalled()

    await createSharedIdentity('New Shared User')
    expect(fakeClient.createAccount).toHaveBeenCalledWith({ name: 'New Shared User' })
    expect(get(identity)?.isSharedLogin).toBe(true)
    expect(get(identity)?.canCopySecretKey).toBe(false)
  })
})
