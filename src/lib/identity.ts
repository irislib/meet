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
const SHARED_IDENTITY_PREFIX = 'shared:'

export const identity = writable<Identity | null>(null)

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
  try { localStorage.setItem(IDENTITY_STORAGE_KEY, privkeyHex); return true }
  catch { console.warn('Failed to save identity to localStorage'); return false }
}

export function saveSharedIdentity(ownerPubkey: string): boolean {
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
      if (!resolution.unavailable) {
        const kept = resolution.accounts.find((account) => account.pubkey === ownerPubkey)
        if (kept && sharedLogin.readSelection()?.kind === 'shared') {
          activateSharedAccount(kept, displayName ?? kept.name ?? resolveLocalProfileName(kept.pubkey))
          return true
        }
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
  const pubkey = get(identity)?.pubkey
  identity.set(null)
  clearStoredIdentity()
  clearLocalProfile(pubkey)
  if (isSharedLoginEnabled()) {
    void sharedLogin.signOut()
  }
}

export function hasNip07(): boolean {
  return typeof window !== 'undefined' && !!window.nostr
}
