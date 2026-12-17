import { requestBrowserSigner, restoreBrowserSigner, isBrowserSignerSession, type BrowserSignerSession } from '@iris/identity/browserSigner'
import { createNostrIdentitySignerFromSecretKey, createNostrIdentitySignerFromNip07, type NostrIdentityEventSigner } from '@iris/identity/signers'
import { generateSecretKey, getPublicKey, nip19 } from 'nostr-tools'
import { bytesToHex, hexToBytes } from 'nostr-tools/utils'
import { writable, get } from 'svelte/store'
import { saveLocalProfile, clearLocalProfile, getLocalProfile } from './profile'
import {
  getSharedLoginClient,
  initSharedLoginFlag,
  isSharedLoginEnabled,
  SHARED_LOGIN_REMOTE_SIGNER_PERMISSIONS,
  sharedLogin,
  type SharedLoginAccount,
} from './sharedLogin'

export interface Identity {
  pubkey: string
  signer: NostrIdentityEventSigner
  displayName: string | null
  isNip07: boolean
  isSharedLogin?: boolean
  canCopySecretKey: boolean
}

const IDENTITY_STORAGE_KEY = 'iris-meet-identity'
const LOCAL_KEYS_STORAGE_KEY = 'iris-meet-local-keys'
const SHARED_IDENTITY_PREFIX = 'shared:'
const HEX_SECRET_PATTERN = /^[0-9a-f]{64}$/i

export interface SavedLocalAccount {
  pubkey: string
  npub: string
  displayName: string | null
}

export const identity = writable<Identity | null>(null)

function derivePubkeyFromHex(privkeyHex: string): string | null {
  const normalized = privkeyHex.trim().toLowerCase()
  if (!HEX_SECRET_PATTERN.test(normalized)) return null
  const bytes = hexToBytes(normalized)
  try {
    return getPublicKey(bytes)
  } catch {
    return null
  } finally {
    bytes.fill(0)
  }
}

function readStoredLocalKeyMap(): Map<string, string> {
  const map = new Map<string, string>()
  try {
    const raw = localStorage.getItem(LOCAL_KEYS_STORAGE_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item !== 'string') continue
          const normalized = item.trim().toLowerCase()
          const pubkey = derivePubkeyFromHex(normalized)
          if (pubkey && !map.has(pubkey)) {
            map.set(pubkey, normalized)
          }
        }
      }
    }
  } catch { /* Storage is optional. */ }
  return map
}

function writeStoredLocalKeyMap(map: Map<string, string>): void {
  try {
    if (map.size === 0) {
      localStorage.removeItem(LOCAL_KEYS_STORAGE_KEY)
    } else {
      localStorage.setItem(LOCAL_KEYS_STORAGE_KEY, JSON.stringify([...map.values()]))
    }
  } catch { /* Storage is optional. */ }
}

function rememberLocalPrivkey(privkeyHex: string): void {
  const normalized = privkeyHex.trim().toLowerCase()
  const pubkey = derivePubkeyFromHex(normalized)
  if (!pubkey) return
  const map = readStoredLocalKeyMap()
  if (map.get(pubkey) === normalized) return
  map.set(pubkey, normalized)
  writeStoredLocalKeyMap(map)
}

function removeLocalPrivkeyFromBackup(pubkey: string): boolean {
  const normalized = pubkey.trim().toLowerCase()
  const map = readStoredLocalKeyMap()
  if (!map.delete(normalized)) return false
  writeStoredLocalKeyMap(map)
  return true
}

function preserveCurrentLocalPrivkey(): void {
  const currentStored = loadStoredIdentity()
  if (currentStored && HEX_SECRET_PATTERN.test(currentStored.trim())) {
    rememberLocalPrivkey(currentStored)
  }
}

export function listSavedLocalAccounts(): SavedLocalAccount[] {
  const map = readStoredLocalKeyMap()
  const currentStored = loadStoredIdentity()
  if (currentStored && HEX_SECRET_PATTERN.test(currentStored.trim())) {
    const normalized = currentStored.trim().toLowerCase()
    const pubkey = derivePubkeyFromHex(normalized)
    if (pubkey && !map.has(pubkey)) {
      map.set(pubkey, normalized)
    }
  }
  const accounts: SavedLocalAccount[] = []
  for (const pubkey of map.keys()) {
    accounts.push({
      pubkey,
      npub: nip19.npubEncode(pubkey),
      displayName: resolveLocalProfileName(pubkey),
    })
  }
  return accounts
}

export function parseSecretKeyHex(input: string): string {
  const trimmed = input.trim()
  if (HEX_SECRET_PATTERN.test(trimmed)) {
    const normalized = trimmed.toLowerCase()
    if (!derivePubkeyFromHex(normalized)) throw new Error('Invalid secret key')
    return normalized
  }
  try {
    const decoded = nip19.decode(trimmed)
    if (decoded.type !== 'nsec') throw new Error('Invalid secret key')
    const bytes = new Uint8Array(decoded.data as Uint8Array)
    try {
      getPublicKey(bytes)
      return bytesToHex(bytes)
    } finally {
      bytes.fill(0)
    }
  } catch {
    throw new Error('Invalid secret key')
  }
}

export function generateNewIdentity(): { privkey: string; pubkey: string; nsec: string } {
  const privkeyBytes = generateSecretKey()
  return {
    privkey: bytesToHex(privkeyBytes),
    pubkey: getPublicKey(privkeyBytes),
    nsec: nip19.nsecEncode(privkeyBytes),
  }
}

export function loadStoredIdentity(): string | null {
  try { return localStorage.getItem(IDENTITY_STORAGE_KEY) } catch { return null }
}

export function saveIdentity(privkeyHex: string): boolean {
  if (HEX_SECRET_PATTERN.test(privkeyHex.trim())) {
    rememberLocalPrivkey(privkeyHex)
  } else {
    preserveCurrentLocalPrivkey()
  }
  try { localStorage.setItem(IDENTITY_STORAGE_KEY, privkeyHex); return true }
  catch { console.warn('Failed to save identity to localStorage'); return false }
}

export function saveSharedIdentity(ownerPubkey: string): boolean {
  preserveCurrentLocalPrivkey()
  try { localStorage.setItem(IDENTITY_STORAGE_KEY, `${SHARED_IDENTITY_PREFIX}${ownerPubkey.toLowerCase()}`); return true }
  catch { console.warn('Failed to save shared identity to localStorage'); return false }
}

export function getLocalProfileNsec(pubkey: string): string | null {
  const current = get(identity)
  if (!current?.canCopySecretKey || current.isSharedLogin || current.pubkey !== pubkey) return null
  const stored = loadStoredIdentity()
  if (!stored || !/^[0-9a-f]{64}$/i.test(stored)) return null
  const bytes = hexToBytes(stored)
  try {
    return getPublicKey(bytes) === pubkey ? nip19.nsecEncode(bytes) : null
  } catch {
    return null
  } finally {
    bytes.fill(0)
  }
}

export function clearStoredIdentity(): void {
  try { localStorage.removeItem(IDENTITY_STORAGE_KEY) }
  catch { console.warn('Failed to clear identity from localStorage') }
}

function resolveLocalProfileName(pubkey: string): string | null {
  const localProfile = getLocalProfile()
  if (!localProfile || localProfile.pubkey !== pubkey) return null
  return localProfile.display_name || localProfile.name || null
}

function activateIdentity(next: Identity) {
  identity.set(next)
  if (next.displayName) saveLocalProfile(next.pubkey, next.displayName)
}

function activateSharedAccount(
  account: Pick<SharedLoginAccount, 'pubkey' | 'method' | 'name'>,
  displayName: string | null = null,
): void {
  const normalizedPubkey = account.pubkey.trim().toLowerCase()
  const signer = sharedLogin.createEventSigner(normalizedPubkey)
  const trimmedName = displayName?.trim() || account.name?.trim() || null
  activateIdentity({
    pubkey: normalizedPubkey,
    signer,
    displayName: trimmedName,
    isNip07: account.method === 'extension',
    isSharedLogin: true,
    canCopySecretKey: false,
  })
  saveSharedIdentity(normalizedPubkey)
}

async function activateLocalPrivkey(
  privkeyHex: string,
  displayName: string | null = null,
  persistSelection = false,
): Promise<void> {
  const normalized = privkeyHex.trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(normalized)) throw new Error('Invalid secret key')
  const signer = createNostrIdentitySignerFromSecretKey(hexToBytes(normalized))
  const pubkey = await signer.getPublicKey()
  const trimmedName = displayName?.trim() || null
  activateIdentity({
    pubkey,
    signer,
    displayName: trimmedName,
    isNip07: false,
    isSharedLogin: false,
    canCopySecretKey: saveIdentity(normalized),
  })
  if (persistSelection && isSharedLoginEnabled()) {
    sharedLogin.selectLocalAccount(pubkey)
  }
}

async function activateLocalNip07(displayName: string | null = null, persistSelection = false): Promise<void> {
  if (!window.nostr) throw new Error('No NIP-07 extension found')
  const signer = createNostrIdentitySignerFromNip07(window.nostr)
  const pubkey = await signer.getPublicKey()
  const trimmedName = displayName?.trim() || null
  activateIdentity({
    pubkey,
    signer,
    displayName: trimmedName,
    isNip07: true,
    isSharedLogin: false,
    canCopySecretKey: false,
  })
  saveIdentity('nip07')
  if (persistSelection && isSharedLoginEnabled()) {
    sharedLogin.selectLocalAccount(pubkey)
  }
}

export async function loginWithPrivkey(
  privkeyHex: string,
  displayName: string | null = null,
  options: { localOnly?: boolean } = {},
): Promise<void> {
  const normalized = privkeyHex.trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(normalized)) throw new Error('Invalid secret key')
  const trimmedName = displayName?.trim() || null
  if (!options.localOnly && isSharedLoginEnabled()) {
    const secretBytes = hexToBytes(normalized)
    let nsec: string
    try {
      nsec = nip19.nsecEncode(secretBytes)
    } finally {
      secretBytes.fill(0)
    }
    const account = await sharedLogin.importNsec(nsec, trimmedName ? { name: trimmedName } : undefined)
    if (account) {
      activateSharedAccount(account, trimmedName ?? account.name ?? null)
      return
    }
  }
  await activateLocalPrivkey(normalized, trimmedName, true)
}

export async function loginWithSecretKey(
  input: string,
  displayName: string | null = null,
  options: { localOnly?: boolean } = {},
): Promise<void> {
  const privkeyHex = parseSecretKeyHex(input)
  await loginWithPrivkey(privkeyHex, displayName, options)
}

export async function switchToLocalAccount(
  pubkey: string,
  displayName: string | null = null,
): Promise<boolean> {
  const normalized = pubkey.trim().toLowerCase()
  const map = readStoredLocalKeyMap()
  let privkeyHex = map.get(normalized) ?? null
  if (!privkeyHex) {
    const currentStored = loadStoredIdentity()
    if (currentStored && HEX_SECRET_PATTERN.test(currentStored.trim()) && derivePubkeyFromHex(currentStored) === normalized) {
      privkeyHex = currentStored.trim().toLowerCase()
    }
  }
  if (!privkeyHex) return false
  await activateLocalPrivkey(privkeyHex, displayName ?? resolveLocalProfileName(normalized), true)
  return true
}

export function removeLocalAccount(pubkey: string): boolean {
  const normalized = pubkey.trim().toLowerCase()
  let removed = removeLocalPrivkeyFromBackup(normalized)
  const currentStored = loadStoredIdentity()
  if (currentStored && HEX_SECRET_PATTERN.test(currentStored.trim()) && derivePubkeyFromHex(currentStored) === normalized) {
    clearStoredIdentity()
    removed = true
  }
  if (!removed) return false

  const current = get(identity)
  if (current && !current.isSharedLogin && current.pubkey === normalized) {
    identity.set(null)
    clearStoredIdentity()
    clearLocalProfile(normalized)
    if (isSharedLoginEnabled()) {
      void sharedLogin.signOut({ localOnly: true })
    }
  }
  return true
}

export async function removeSharedAccount(pubkey: string): Promise<boolean> {
  const normalized = pubkey.trim().toLowerCase()
  if (!normalized || !isSharedLoginEnabled()) return false
  const removed = await sharedLogin.removeAccount(normalized)
  if (!removed) return false

  const current = get(identity)
  if (current?.isSharedLogin && current.pubkey === normalized) {
    identity.set(null)
    clearStoredIdentity()
    clearLocalProfile(normalized)
    void sharedLogin.signOut({ localOnly: true })
  }
  return true
}

export async function loginWithSharedAccount(pubkey: string, displayName: string | null = null): Promise<void> {
  const normalizedPubkey = pubkey.trim().toLowerCase()
  const sharedClient = getSharedLoginClient()
  const verifiedPubkey = await sharedClient.getPublicKey(normalizedPubkey)
  const trimmedName = displayName?.trim() || null
  activateSharedAccount({ pubkey: verifiedPubkey, name: trimmedName ?? undefined }, trimmedName)
  await sharedLogin.selectSharedAccount(verifiedPubkey, {
    ...(trimmedName ? { name: trimmedName } : {}),
    syncGlobal: true,
  })
}

export async function createSharedIdentity(displayName: string | null = null): Promise<boolean> {
  const trimmed = displayName?.trim() || undefined
  const account = await sharedLogin.createAccount(trimmed ? { name: trimmed } : {})
  if (!account) return false
  activateSharedAccount(account, trimmed ?? account.name ?? null)
  return true
}

function activateRemoteSigner(session: BrowserSignerSession, displayName: string | null): void {
  activateIdentity({
    pubkey: session.pubkey,
    signer: restoreBrowserSigner(session),
    displayName,
    isNip07: false,
    isSharedLogin: false,
    canCopySecretKey: false,
  })
}

export async function loginWithRemoteSigner(displayName: string | null): Promise<boolean> {
  const session = await requestBrowserSigner({
    name: 'Iris Meet',
    permissions: SHARED_LOGIN_REMOTE_SIGNER_PERMISSIONS,
  })
  if (!session) return false
  const trimmedName = displayName?.trim() || null
  if (isSharedLoginEnabled()) {
    const account = await sharedLogin.importRemoteSigner(session, trimmedName ? { name: trimmedName } : undefined)
    if (account) {
      activateSharedAccount(account, trimmedName ?? account.name ?? null)
      return true
    }
  }
  activateRemoteSigner(session, trimmedName)
  saveIdentity(JSON.stringify(session))
  if (isSharedLoginEnabled()) {
    sharedLogin.selectLocalAccount(session.pubkey)
  }
  return true
}

export async function loginWithNip07(displayName: string | null = null): Promise<void> {
  if (!window.nostr) throw new Error('No NIP-07 extension found')
  const signer = createNostrIdentitySignerFromNip07(window.nostr)
  const pubkey = await signer.getPublicKey()
  const trimmedName = displayName?.trim() || null
  if (isSharedLoginEnabled()) {
    const account = await sharedLogin.registerExtension(
      { pubkey, ...(trimmedName ? { name: trimmedName } : {}) },
      trimmedName ? { name: trimmedName } : undefined,
    )
    if (account) {
      activateSharedAccount(account, trimmedName ?? account.name ?? null)
      return
    }
  }
  activateIdentity({
    pubkey,
    signer,
    displayName: trimmedName,
    isNip07: true,
    isSharedLogin: false,
    canCopySecretKey: false,
  })
  saveIdentity('nip07')
  if (isSharedLoginEnabled()) {
    sharedLogin.selectLocalAccount(pubkey)
  }
}

export async function autoLogin(displayName: string | null = null): Promise<boolean> {
  initSharedLoginFlag()
  // Check stored user identity (URL hash holds the meeting key, not the user identity).
  const storedValue = loadStoredIdentity()
  if (storedValue) {
    if (storedValue.startsWith(SHARED_IDENTITY_PREFIX)) {
      const ownerPubkey = storedValue.slice(SHARED_IDENTITY_PREFIX.length).trim().toLowerCase()
      if (!ownerPubkey || !/^[0-9a-f]{64}$/.test(ownerPubkey)) {
        clearStoredIdentity()
        return false
      }
      if (!isSharedLoginEnabled()) {
        return false
      }
      const resolution = await sharedLogin.resolveStartupSession({
        currentAccountKind: 'shared',
        currentPubkey: ownerPubkey,
      })
      if (resolution.action === 'activate') {
        activateSharedAccount(
          resolution.account,
          displayName ?? resolution.account.name ?? resolveLocalProfileName(resolution.account.pubkey),
        )
        return true
      }
      if (resolution.action === 'sign_out') {
        identity.set(null)
        clearStoredIdentity()
        clearLocalProfile(ownerPubkey)
        return false
      }
      if (resolution.unavailable) {
        const selection = sharedLogin.readSelection()
        const cachedName = selection?.kind === 'shared' && selection.pubkey === ownerPubkey ? selection.name : undefined
        activateSharedAccount(
          { pubkey: ownerPubkey, name: cachedName },
          displayName ?? cachedName ?? resolveLocalProfileName(ownerPubkey),
        )
        return true
      }
      const kept = resolution.accounts.find((account) => account.pubkey === ownerPubkey)
      if (kept && sharedLogin.readSelection()?.kind === 'shared') {
        activateSharedAccount(kept, displayName ?? kept.name ?? resolveLocalProfileName(kept.pubkey))
        return true
      }
      return false
    }
    if (storedValue.startsWith('{')) {
      try {
        const session: unknown = JSON.parse(storedValue)
        if (isBrowserSignerSession(session)) {
          activateRemoteSigner(session, displayName ?? resolveLocalProfileName(session.pubkey))
          return true
        }
      } catch { /* Reopen account selection when the stored session is invalid. */ }
      clearStoredIdentity()
      return false
    }
    if (storedValue === 'nip07') {
      if (hasNip07()) {
        try {
          const fallbackName = displayName ?? getLocalProfile()?.display_name ?? getLocalProfile()?.name ?? null
          await activateLocalNip07(fallbackName, false)
          return true
        } catch { /* Extension denied or removed. */ }
      }
      clearStoredIdentity()
      return false
    }
    try {
      const fallbackName = displayName ?? getLocalProfile()?.display_name ?? getLocalProfile()?.name ?? null
      await activateLocalPrivkey(storedValue, fallbackName, false)
      return true
    } catch {
      clearStoredIdentity()
      return false
    }
  }

  if (isSharedLoginEnabled()) {
    const resolution = await sharedLogin.resolveStartupSession({ currentAccountKind: 'none' })
    if (resolution.action === 'activate') {
      activateSharedAccount(
        resolution.account,
        displayName ?? resolution.account.name ?? resolveLocalProfileName(resolution.account.pubkey),
      )
      return true
    }
  }

  return false
}

export function logout(): void {
  const current = get(identity)
  const stored = loadStoredIdentity()
  const pubkey = current?.pubkey
  const isShared = current ? Boolean(current.isSharedLogin) : Boolean(stored?.startsWith(SHARED_IDENTITY_PREFIX))
  if (!isShared && pubkey) {
    removeLocalPrivkeyFromBackup(pubkey)
  }
  identity.set(null)
  clearStoredIdentity()
  clearLocalProfile(pubkey)
  if (isSharedLoginEnabled()) {
    void sharedLogin.signOut(isShared ? undefined : { localOnly: true })
  }
}

export function hasNip07(): boolean {
  return typeof window !== 'undefined' && !!window.nostr
}
