import { readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
const lockfile = await readFile(new URL('pnpm-lock.yaml', root), 'utf8')

const releases = {
  "@fips/core": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.68/fips-core-0.0.63.tgz",
    "integrity": "sha512-EJ28RIWragrET0stR4rkdiOP3bsjUqOBEH0ARy7/t/uj0nbihpk4Tmo7wQWJKyFxhJvwsx4mgHp36oAiAY+/wQ=="
  },
  "@fips/transport-webrtc": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.68/fips-transport-webrtc-0.0.67.tgz",
    "integrity": "sha512-6lkUOomu42dPlZ5UntKAsVsD1fTwOGGNtyTlFy/EhWNzcXa+aJBdR8I5K7qlWbEFyd532mPERW+SgpuMv6YzTQ=="
  },
  "@fips/transport-websocket": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.68/fips-transport-websocket-0.0.21.tgz",
    "integrity": "sha512-dZgeF9KeRJv0lEJ1UHKWCWuYVP1+G1DHALHgdPZZDsx7+grVrpc84HrH+qSM7nu/b69XP3FD5puwi5/SRx+qaA=="
  },
  "@iris/svelte-ui": {
    "url": "https://github.com/mmalmi/iris-kit/releases/download/runtime-v0.2.18/iris-svelte-ui-0.1.7.tgz",
    "integrity": "sha512-ucMoZ+SyxpOosGQvAUXuPbhkXhjHjQhPr5qOh85MjdALFITAicYXKT0vN6ZdngINrNQxWjSks42Ek1xcq2ZOUA=="
  },
  "@iris/identity": {
    "url": "https://github.com/mmalmi/iris-kit/releases/download/runtime-v0.2.9/iris-identity-0.4.0.tgz",
    "integrity": "sha512-ZZ7qRjOXl+7fLqsSrWEn9eOysrsbXDsHQz6uxZZw+4wnw3qZXi3xHVdWAia7ykTmFm3euDjNHA+raG33xjacWg=="
  },
  "@hashtree/core": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.55/hashtree-core-0.4.3.tgz",
    "integrity": "sha512-odtfys/CGuAT0uukaIUDmpNBl9Ugvw3Ym+2O8h8m6KtQlXZsJDwJieFHYLl7B+Pb6LL5D+k3jTBrSZH2ZYJNRQ=="
  },
  "@hashtree/dexie": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.46/hashtree-dexie-0.1.15.tgz",
    "integrity": "sha512-YPn2gh0QQQRMcZY3zYmkycLqBjKJhA8GEmWq2/LPSbD0441YEQPCkWvTfAgRUsXA+gvjxB51tvqev1caXylp8A=="
  },
  "@hashtree/worker": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.55/hashtree-worker-0.4.35.tgz",
    "integrity": "sha512-B0TFdId6Lqlw4Ot66PBff//m3ePhY4QY9zx+RYiJihNoehI0JtBI5tdFUgSxoiHlbW1nok2wTm9t6Il1WYSQHw=="
  },
  "nostr-pubsub": {
    "url": "https://github.com/mmalmi/nostr-pubsub/releases/download/nostr-pubsub-ts-v0.5.44/nostr-pubsub-0.5.44.tgz",
    "integrity": "sha512-UUvj/uzszzpM31coSwN8XlHdMzs52Ig284bQE5bj5Gm/O4QNGaiARs6ZF3xAPYbuww2JVaWmZY7mWemhe3OHrg=="
  },
  "nostr-social-graph": {
    "url": "https://github.com/mmalmi/nostr-social-graph/releases/download/v4.2.6/nostr-social-graph-4.2.6.tgz",
    "integrity": "sha512-JND4ImunW/tH8SotXjWqvgXH0sCEX2xYiRHwAWnBRN2zkDk0WPmMcrK3qBIztGML03uMv4Dfjl8M5K/ykBKz1A=="
  },
  "@hashtree/index": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.55/hashtree-index-0.1.16.tgz",
    "integrity": "sha512-7EnDx8f7SjK/KNvqLNVXKbvJHSomlfWx90mIWg0RZeXJp8c3OP28WtQQobZX7imkOaPB72O8lPta2Dy9RIrhsw=="
  },
  "@hashtree/collection": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.27/hashtree-collection-0.2.11.tgz",
    "integrity": "sha512-FI6cVBneXSgOEAEeZH6Yv12eC+pZpG2kTCHc9Bt4+bW6Vu0nVNo5V3Gtt5Dk9p8l7G47sq/R9CBbo6A0D+dVwA=="
  },
  "@hashtree/mesh": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.27/hashtree-mesh-0.3.3.tgz",
    "integrity": "sha512-fiLvKjbEO1J/fuj6wcLGjI3RPsPrGgSuc2O+QqN/vX3OSHI7uPS+feH49vFduUMHYM79Yvsrq6MV2XDUiGq59A=="
  },
  "@hashtree/nostr": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.55/hashtree-nostr-0.2.8.tgz",
    "integrity": "sha512-XwKIaV54eRBFh0TqswNkDO+yJ+NLa5HVJxaxbM/as5mbdyG1pVsmBUQJyRaEMGVjcYtPcyR4+0OOdIU/gsdH9A=="
  },
  "@hashtree/nostr-pubsub": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.53/hashtree-nostr-pubsub-0.1.12.tgz",
    "integrity": "sha512-nwn5lRLx9RqVLFmsDmLc/eXq43L46DcSBecrYqu4Lh2lMe6VLDaL8LkqPdfmAnSUMqyfmePYT/OVsNqBdYG7Nw=="
  },
  "@fips/browser": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.68/fips-browser-0.0.28.tgz",
    "integrity": "sha512-08aSc0SM1Dx+IJxe6aCC4JbUrvZTTIeoi4UCJ4JP2DlWtwiYboSyzf9UqLigY3xGLdZIrD/2dO3lLnCQoE/LYg=="
  },
  "@fips/transport-ethernet": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.68/fips-transport-ethernet-0.0.45.tgz",
    "integrity": "sha512-6NNm/kldd8NVSv4KWa1Y9sno/PpUj6CbM416gHXqHW7U6P/ji+KhhtqW/23/6vBrMDEmCAGRD+naz2G1Yjl7Jw=="
  },
  "@fips/transport-memory": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.68/fips-transport-memory-0.0.23.tgz",
    "integrity": "sha512-FafPQjUIfnpyzBx0Pec58/WKv3PCFPUf6WBwDJBVpbKDtci4Rrc3DLCrrxifIFCwy8tdI18WR9HtLruLdWCm7w=="
  },
  "@fips/tcp": {
    "url": "https://github.com/mmalmi/fips-tcp/releases/download/fips-tcp-ts-v0.2.6/fips-tcp-0.2.6.tgz",
    "integrity": "sha512-lXQHNwTZEyXGYWqzRlNyKpb2UgNWJOon6HljbY1F1Ey49Q9IoE/kdF84gaTkrCpMPS8M/A6y5FTaFPOLl60+bw=="
  }
}

const directReleases = new Set([
  '@fips/core', '@fips/transport-webrtc', '@fips/transport-websocket',
  '@iris/svelte-ui', '@iris/identity', '@hashtree/core', '@hashtree/dexie',
  '@hashtree/worker', 'nostr-pubsub', 'nostr-social-graph',
])
const packages = lockfile.split('\npackages:\n')[1]?.split('\nsnapshots:\n')[0] ?? ''
const packageKeys = [...packages.matchAll(/^  '?([^'\n]+?)'?:\s*$/gm)].map(match => match[1])

for (const [name, release] of Object.entries(releases)) {
  if ((directReleases.has(name) || manifest.dependencies?.[name] !== undefined) && manifest.dependencies?.[name] !== release.url) {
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
  if (!resolutions.length && manifest.dependencies?.[name] === undefined) continue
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
