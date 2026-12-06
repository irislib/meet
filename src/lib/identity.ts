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
  readSharedLoginSelection,
  writeSharedLoginSelection,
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

function activateIdentity(next: Identity) {
  identity.set(next)
  if (next.displayName) saveLocalProfile(next.pubkey, next.displayName)
}

export async function loginWithPrivkey(privkeyHex: string, displayName: string | null = null): Promise<void> {
  const normalized = privkeyHex.trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(normalized)) throw new Error('Invalid secret key')
  const signer = createNostrIdentitySignerFromSecretKey(hexToBytes(normalized))
  const pubkey = await signer.getPublicKey()
  activateIdentity({ pubkey, signer, displayName, isNip07: false, isSharedLogin: false, canCopySecretKey: saveIdentity(normalized) })
  if (isSharedLoginEnabled()) {
    writeSharedLoginSelection({ kind: 'local', pubkey })
  }
}

export async function loginWithSharedAccount(pubkey: string, displayName: string | null = null): Promise<void> {
  const normalizedPubkey = pubkey.trim().toLowerCase()
  const sharedClient = getSharedLoginClient()
  const verifiedPubkey = await sharedClient.getPublicKey(normalizedPubkey)
  const signer = sharedClient.createEventSigner(verifiedPubkey)
  const trimmedName = displayName?.trim() || null
  activateIdentity({
    pubkey: verifiedPubkey,
    signer,
    displayName: trimmedName,
    isNip07: false,
    isSharedLogin: true,
    canCopySecretKey: false,
  })
  saveSharedIdentity(verifiedPubkey)
  writeSharedLoginSelection({
    kind: 'shared',
    pubkey: verifiedPubkey,
    ...(trimmedName ? { name: trimmedName } : {}),
  })
}

export async function createSharedIdentity(displayName: string | null = null): Promise<void> {
  const sharedClient = getSharedLoginClient()
  const trimmed = displayName?.trim() || undefined
  const account = await sharedClient.createAccount({ name: trimmed })
  await loginWithSharedAccount(account.pubkey, trimmed ?? account.name ?? null)
}

function activateRemoteSigner(session: BrowserSignerSession, displayName: string | null): void {
  activateIdentity({ pubkey: session.pubkey, signer: restoreBrowserSigner(session), displayName, isNip07: false, isSharedLogin: false, canCopySecretKey: false })
}

export async function loginWithRemoteSigner(displayName: string | null): Promise<boolean> {
  const session = await requestBrowserSigner({ name: 'Iris Meet', permissions: 'sign_event,nip44_encrypt,nip44_decrypt' })
  if (!session) return false
  activateRemoteSigner(session, displayName)
  saveIdentity(JSON.stringify(session))
  if (isSharedLoginEnabled()) {
    writeSharedLoginSelection({ kind: 'local', pubkey: session.pubkey })
  }
  return true
}

export async function loginWithNip07(displayName: string | null = null): Promise<void> {
  if (!window.nostr) throw new Error('No NIP-07 extension found')
  const signer = createNostrIdentitySignerFromNip07(window.nostr)
  const pubkey = await signer.getPublicKey()
  identity.set({ pubkey, signer, displayName, isNip07: true, isSharedLogin: false, canCopySecretKey: false })
  saveIdentity('nip07')
  if (isSharedLoginEnabled()) {
    writeSharedLoginSelection({ kind: 'local', pubkey })
  }
}

export async function autoLogin(displayName: string | null = null): Promise<boolean> {
  initSharedLoginFlag()
  // Check stored user identity (URL hash holds the meeting key, not the user identity).
  const storedValue = loadStoredIdentity()
  if (storedValue) {
    if (!displayName) {
      const localProfile = getLocalProfile()
      displayName = localProfile?.display_name || localProfile?.name || null
    }
    if (storedValue.startsWith(SHARED_IDENTITY_PREFIX)) {
      const ownerPubkey = storedValue.slice(SHARED_IDENTITY_PREFIX.length)
      if (ownerPubkey && /^[0-9a-f]{64}$/i.test(ownerPubkey) && isSharedLoginEnabled()) {
        try {
          await loginWithSharedAccount(ownerPubkey, displayName)
          return true
        } catch {
          return false
        }
      }
      return false
    }
    if (storedValue.startsWith('{')) {
      try {
        const session: unknown = JSON.parse(storedValue)
        if (isBrowserSignerSession(session)) {
          activateRemoteSigner(session, displayName)
          return true
        }
      } catch { /* Reopen account selection when the stored session is invalid. */ }
      clearStoredIdentity()
      return false
    }
    if (storedValue === 'nip07') {
      if (hasNip07()) {
        try { await loginWithNip07(displayName); return true } catch { /* Extension denied or removed. */ }
      }
      clearStoredIdentity()
      return false
    }
    try {
      await loginWithPrivkey(storedValue, displayName)
      return true
    } catch {
      clearStoredIdentity()
      return false
    }
  }

  if (isSharedLoginEnabled()) {
    const selection = readSharedLoginSelection()
    if (selection?.kind !== 'signed_out') {
      try {
        const accounts = await getSharedLoginClient().listAccounts({ timeoutMs: 3_500 })
        const preferred = selection?.kind === 'shared'
          ? accounts.find(account => account.pubkey === selection.pubkey)
          : undefined
        const target = preferred ?? accounts.at(-1)
        if (target) {
          await loginWithSharedAccount(target.pubkey, target.name ?? displayName)
          return true
        }
      } catch {
        // Bridge blocked, offline, or slow: show normal LoginForm.
      }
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
    writeSharedLoginSelection({ kind: 'signed_out' })
  }
}

export function hasNip07(): boolean {
  return typeof window !== 'undefined' && !!window.nostr
}
