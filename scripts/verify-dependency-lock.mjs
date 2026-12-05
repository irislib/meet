import { readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
const lockfile = await readFile(new URL('pnpm-lock.yaml', root), 'utf8')

const releases = {
  "@fips/core": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.69/fips-core-0.0.64.tgz",
    "integrity": "sha512-5xxSTUR9/CLXlsk/N6XDtXnL7fwisgytfNF6gf9J7Jj28aroXcMivd/f8g1gUMfmZuyAZf5Lhfakh2H3qigMrw=="
  },
  "@fips/transport-webrtc": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.69/fips-transport-webrtc-0.0.68.tgz",
    "integrity": "sha512-woi2NpwbgFRg/AK9mXi6WWlbnvzIK1EGwvqQEUYGfHD2RvTK7IAxeXxSEwRnJnpffUdP05hdvVOv4y0e/mKULw=="
  },
  "@fips/transport-websocket": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.69/fips-transport-websocket-0.0.22.tgz",
    "integrity": "sha512-UrcCGMzlnt568WYGiwMZBxQo2WoAkUawefqTF9KgJz+hvUNpKmmBfREj9eV+/0LEGxOyYMRFuhnF+FPFAend1w=="
  },
  "@iris/release-tools": {
    "url": "https://github.com/mmalmi/iris-kit/releases/download/runtime-v0.2.20/iris-release-tools-0.1.3.tgz",
    "integrity": "sha512-Kq0zM8bn5TWBpIE+nlgImg8QQxMk1UnCwMz/24aFglx5rKRUxT5ryjZKmw/yIEZhBelBR9sg4FgHcQ43gBKj/w=="
  },
  "@iris/svelte-ui": {
    "url": "https://github.com/mmalmi/iris-kit/releases/download/runtime-v0.2.20/iris-svelte-ui-0.1.8.tgz",
    "integrity": "sha512-ZdGmYN2ibXpbeyJggEhIYw5PWpGmcvPYOplqKBlkLD7LNcdflncB9sAQl+SMtYbjCpH2DQGtl9ni4NfgZT3bBg=="
  },
  "@iris/identity": {
    "url": "https://github.com/mmalmi/iris-kit/releases/download/runtime-v0.2.9/iris-identity-0.4.0.tgz",
    "integrity": "sha512-ZZ7qRjOXl+7fLqsSrWEn9eOysrsbXDsHQz6uxZZw+4wnw3qZXi3xHVdWAia7ykTmFm3euDjNHA+raG33xjacWg=="
  },
  "@hashtree/core": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.66/hashtree-core-0.4.4.tgz",
    "integrity": "sha512-Sh/YAsJ9mLzxijY2GCXppkVaxRdFrIg/xtMybJ4Finv/BS81UBeCFtjwU35scB2BPgemACQQ4+u+qp1Zcsy1Eg=="
  },
  "@hashtree/dexie": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.66/hashtree-dexie-0.1.16.tgz",
    "integrity": "sha512-nB7j5A2zmxspqds0g7eYW7Bcs31RN+lNs74PxpciINOwbCd2v4EwCjrCGUvkIMfMFHaf2PaBlAyvS7nRxkMurg=="
  },
  "@hashtree/worker": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.67/hashtree-worker-0.4.38.tgz",
    "integrity": "sha512-IyKFURj8G8iN7Vg1wcCrtfZt4hHeZoxPLfQOMcHXH4K1Xdymj/lJtbL5mxoCN2g8gsjAYJDuCkNocpdfP2vWPw=="
  },
  "nostr-pubsub": {
    "url": "https://github.com/mmalmi/nostr-pubsub/releases/download/nostr-pubsub-ts-v0.5.46/nostr-pubsub-0.5.46.tgz",
    "integrity": "sha512-mHOa/ZKHaL5FnZsuWFxjlc/4SgEcYikkU2XBrMmIKuAdJWINqc//bYiIHrFtUnx7N89CzhTF4Xw+uu6COnPmdA=="
  },
  "nostr-social-graph": {
    "url": "https://github.com/mmalmi/nostr-social-graph/releases/download/v4.2.6/nostr-social-graph-4.2.6.tgz",
    "integrity": "sha512-JND4ImunW/tH8SotXjWqvgXH0sCEX2xYiRHwAWnBRN2zkDk0WPmMcrK3qBIztGML03uMv4Dfjl8M5K/ykBKz1A=="
  },
  "@hashtree/index": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.66/hashtree-index-0.1.23.tgz",
    "integrity": "sha512-+Pf/5tEuPKnhIy+TxkN2TXAemwggTmsaXb3VTLRg3VzDsuROTEXJSAQYG82r4oGhbNvcXACOk7t1oP7ccoAIBA=="
  },
  "@hashtree/collection": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.66/hashtree-collection-0.2.15.tgz",
    "integrity": "sha512-mrMmBT8kubM0NnYQm8ecobsEDS0eHZWW+ALnn9vvJYkIW1uf9eRu4ijNokiVwhg1tOSf4AMk0w+97y9pLM/UwA=="
  },
  "@hashtree/mesh": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.66/hashtree-mesh-0.3.4.tgz",
    "integrity": "sha512-Hd4A4xsX4Yt3oAaSBY79K7dVSsTDB52T10IO87RODV6DUAutgxqALIV4//xkgt4bevB9q1lIACLjSB3Ry5b0Kg=="
  },
  "@hashtree/nostr": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.66/hashtree-nostr-0.2.14.tgz",
    "integrity": "sha512-gOmPIWQOD9wqEU2D5IMFDUeEDOeLmekBfRmSZfeKxgG1+dBoRDcLpZKQPYSXBzXbEjpJ9/wDLkmxO8T8QgOZhw=="
  },
  "@hashtree/nostr-pubsub": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.66/hashtree-nostr-pubsub-0.1.20.tgz",
    "integrity": "sha512-3m1ghJbzpFc++N9o5thucT+ueZwO4R9iPlZ3TVrKAKV2MJY0CvYwdAXD7pIt+MULiOf7RL+n6ouwO/0n2h+koQ=="
  },
  "@fips/browser": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.69/fips-browser-0.0.29.tgz",
    "integrity": "sha512-nZ3a0mXV6W9VcCPa/lwV1nnpAMCo+UMK19iDL9ChGqY02nFjvWiVB4lOxgBHWN5mPorKKfFrUNB3wcxVD5FGFQ=="
  },
  "@fips/transport-ethernet": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.69/fips-transport-ethernet-0.0.46.tgz",
    "integrity": "sha512-T6wd1+6ZQ54/sf4i+ppaGq6eYvNKr53pWHkwO/7sgGWDm3QzZjtjqJs+g2Fx1Jw9N4OMq2XzjgeC+Bv2lS94Yw=="
  },
  "@fips/transport-memory": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.69/fips-transport-memory-0.0.24.tgz",
    "integrity": "sha512-3U4JERiu2ft18wtMu3wNExJ5RiRGiBag1dz+98lnHF3+8vehqc3H1UprgNE1sKZNBdm3212Q55YMDwtIFKnhuA=="
  },
  "@fips/tcp": {
    "url": "https://github.com/mmalmi/fips-tcp/releases/download/fips-tcp-ts-v0.2.9/fips-tcp-0.2.9.tgz",
    "integrity": "sha512-Nw4UVlH20mUXZSN0I5YcilDMA3zaYKx+etTx0+RNm1xCiwlFKnbP0yfqd4eygZWhxbQj1TFC5nFhS6xsMJ2N/w=="
  }
}

const directReleases = new Set([
  '@fips/core', '@fips/transport-webrtc', '@fips/transport-websocket',
  '@iris/svelte-ui', '@iris/identity', '@hashtree/core', '@hashtree/dexie',
  '@hashtree/worker', 'nostr-pubsub', 'nostr-social-graph',
])
const devReleases = new Set([
  '@iris/release-tools',
])
const packages = lockfile.split('\npackages:\n')[1]?.split('\nsnapshots:\n')[0] ?? ''
const packageKeys = [...packages.matchAll(/^  '?([^'\n]+?)'?:\s*$/gm)].map(match => match[1])

for (const [name, release] of Object.entries(releases)) {
  if ((directReleases.has(name) || manifest.dependencies?.[name] !== undefined) && manifest.dependencies?.[name] !== release.url) {
    throw new Error(`${name} must use immutable release ${release.url}`)
  }
  if ((devReleases.has(name) || manifest.devDependencies?.[name] !== undefined) && manifest.devDependencies?.[name] !== release.url) {
    throw new Error(`${name} must use immutable release ${release.url}`)
  }

  const cohort = name.startsWith('@hashtree/') || name.startsWith('@fips/') || ['nostr-pubsub', 'nostr-social-graph'].includes(name)
  if (cohort && manifest.pnpm?.overrides?.[name] !== release.url) {
    throw new Error(`${name} must pin direct and nested consumers with a root override`)
  }
  const key = `${name}@${release.url}`
  const resolutions = packageKeys.filter(value => value.startsWith(`${name}@`))
  if (resolutions.some(value => value !== key)) {
    throw new Error(`${name} has an unapproved nested resolution`)
  }
  // Some complete FIPS cohort overrides are not reached by this browser app.
  if (!resolutions.length && manifest.dependencies?.[name] === undefined && manifest.devDependencies?.[name] === undefined) continue
  const start = Math.max(lockfile.indexOf(`  '${key}':`), lockfile.indexOf(`  ${key}:`))
  const end = lockfile.indexOf('\n\n', start)
  const entry = start >= 0 ? lockfile.slice(start, end < 0 ? undefined : end) : ''
  if (!entry.includes(`tarball: ${release.url}`) || !entry.includes(`integrity: ${release.integrity}`)) {
    throw new Error(`${name} lock entry is missing its verified release integrity`)
  }
}

for (const [name, specifier] of Object.entries(manifest.dependencies ?? {})) {
  if (/^(?:file|link|workspace):/.test(specifier)) {
    throw new Error(`${name} must not depend on a mutable sibling workspace`)
  }
}
if (/\b(?:file|link):\.\.\//.test(lockfile)) {
  throw new Error('Lockfile must not resolve mutable sibling workspaces')
}

for (const script of ['build', 'check', 'test', 'test:e2e', 'test:offline', 'publish:iris', 'release:iris']) {
  if (!manifest.scripts?.[script]?.startsWith('pnpm run verify:dependency-lock')) {
    throw new Error(`${script} must verify immutable dependency integrity first`)
  }
}

console.log('Verified immutable Meet runtime release integrity')
