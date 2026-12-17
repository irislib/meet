import { readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
const lockfile = await readFile(new URL('pnpm-lock.yaml', root), 'utf8')

const releases = {
  "@fips/core": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.73/fips-core-0.0.68.tgz",
    "integrity": "sha512-jJYhFLNAUEGuz6mgsgQ+NiRdw2hKRcHfsjLSTVDC8TB3y8t4tM/VNeCkurE+C51fVQ/ggGW3UxVgbmImJ9x1jw=="
  },
  "@fips/transport-webrtc": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.73/fips-transport-webrtc-0.0.72.tgz",
    "integrity": "sha512-eRMJEh0syUEu7iR5xz5nVbiE1kQPTJuwjGyEOBA6sL1C78KbiBFvhcY/17bB6YQP8adi1Uv9gXfge3sZMBkjxA=="
  },
  "@fips/transport-websocket": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.73/fips-transport-websocket-0.0.26.tgz",
    "integrity": "sha512-qzridjIguX++kpXYJr0ZKDA59LstnaKWD74unH5bWeg4/LAn1XBxNsfomJKlJeEUh4D43RuUUTfJc56mFxVJpQ=="
  },
  "@iris/calls": {
    "url": "https://github.com/mmalmi/iris-kit/releases/download/runtime-v0.2.52/iris-calls-0.1.4.tgz",
    "integrity": "sha512-ZlNEy2eR3+vNuVkEo+pylKgQN2hLyLf6Wy1VGkIcLZA9m0F7rLHzK1JtEfpXDpM1SW7rPJuqi1U6vrZMQvcHWQ=="
  },
  "@iris/release-tools": {
    "url": "https://github.com/mmalmi/iris-kit/releases/download/runtime-v0.2.29/iris-release-tools-0.2.1.tgz",
    "integrity": "sha512-Zjiioz4noJzdfMrv6KCZ/htXIxugX+NPYT1Hl3BxdvGtudaJ2HWt7zrJz604NhaYdaoAoRkdh638jCgN6nxWnw=="
  },
  "@iris/svelte-ui": {
    "url": "https://github.com/mmalmi/iris-kit/releases/download/runtime-v0.2.29/iris-svelte-ui-0.1.9.tgz",
    "integrity": "sha512-ZU0l/W71JMhtSN51w1Yx58MPxGQoQi2Jwj+nr++cgUvHmCG8jq8aiKX34evsZO1tKSyPZ9bmgqb3t2e/IR1kGA=="
  },
  "@iris/identity": {
    "url": "https://github.com/mmalmi/iris-kit/releases/download/runtime-v0.2.48/iris-identity-0.6.4.tgz",
    "integrity": "sha512-t6s5MUSaxTRL+loldez19AOlDw4skZveG6269OfSwG/SDaC9gJEo2d4Q1kx0fTdrvmQquGfGHw1pddF/I11xyw=="
  },
  "@hashtree/core": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.71/hashtree-core-0.4.6.tgz",
    "integrity": "sha512-TEj6L70hZrOkymftVo08UQSd0HQHz+R7BFYel1XrL/RJTnq2hAmbRYMVSHhCzyh2HPK489hO4GlYwP7Jubqlvg=="
  },
  "@hashtree/dexie": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.72/hashtree-dexie-0.1.18.tgz",
    "integrity": "sha512-hOtLKDVpyjfCTc3psPzxCbZvNNIpSFajqoOQ7Wvql5AIusY90OEkX7MeSNwy8ui+Nf4n+WwzWTmjeyQ7CLx7+A=="
  },
  "@hashtree/worker": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.78/hashtree-worker-0.4.46.tgz",
    "integrity": "sha512-icH+idY9yBLG8JsvDEQ73uSCnOJ1l6wGU6fvqu/HMVDwpz93XB4TyNxPSROKN1I7csUX0G8VOXmykGIOJdJehA=="
  },
  "nostr-pubsub": {
    "url": "https://github.com/mmalmi/nostr-pubsub/releases/download/nostr-pubsub-ts-v0.5.55/nostr-pubsub-0.5.55.tgz",
    "integrity": "sha512-o1zMXzETK6z3EEwMCv70EVN99X9U+l5jp0Kwd0rVtJejQM/4eauluHUePyLqsRyy1Hyz2TwQC3e6kK3Qj3nJTg=="
  },
  "nostr-social-graph": {
    "url": "https://github.com/mmalmi/nostr-social-graph/releases/download/v4.4.2/nostr-social-graph-4.4.2.tgz",
    "integrity": "sha512-IKrcQi8rEYBIcBWOAhtTfqsjRLikxT5HQxWrcXNcS8vuDGnXUwC2cMGae6PonV5KmqZ/WE+pD209fia86IsAew=="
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
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.71/hashtree-mesh-0.3.5.tgz",
    "integrity": "sha512-XkfW9Z+9TYSIzcpRGHtMXhoUm+Ol2N1RtUiZXxoEmaDUaVaLlpgGBNaujpcRmeDYX0IoGmYQ8v2eqOe7pTJjGg=="
  },
  "@hashtree/nostr": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.78/hashtree-nostr-0.2.18.tgz",
    "integrity": "sha512-VGorBYNsLBZp4arOzaq1rycd4yFp5JLwxdkVTNZg1HV8o/5PiSpLZR1tQd6iLayRyDPVeIbphZzn/cLqRkoftw=="
  },
  "@hashtree/nostr-pubsub": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.78/hashtree-nostr-pubsub-0.1.23.tgz",
    "integrity": "sha512-5gttW8xxOU8s+i0VzimeeoBBkFTrnEeLdBLXEy0jKO1aixK8Gx+SIZjMH5uLILcd2/u7eQGt81A5yEOdOOwT/g=="
  },
  "@fips/browser": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.73/fips-browser-0.0.33.tgz",
    "integrity": "sha512-AHC3yHBPdCVnTV0GxwsDsXVlDQ62TxsvEdiofWpAmIydisFLskrIIBIWrthq9sWhhoyOnQsnq+QcLa2gowKW2Q=="
  },
  "@fips/transport-ethernet": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.73/fips-transport-ethernet-0.0.50.tgz",
    "integrity": "sha512-XOm6gFLvvEfZwvAJgzeoWRxMA+9HlGc9x1fD7tE43LYyvsvROA+nKOmF4KSKUKN8xZbsJxHnizxaKPrOjyqdJQ=="
  },
  "@fips/transport-memory": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.73/fips-transport-memory-0.0.28.tgz",
    "integrity": "sha512-BB0scuFVAlH1W1mFsxvs8o2y1hjAY6gLSS2waE05pwkJzYeqvJm+XzY/lLC6D8yAtzfmMkuoo11sempd8CdI5A=="
  },
  "@fips/tcp": {
    "url": "https://github.com/mmalmi/fips-tcp/releases/download/fips-tcp-ts-v0.2.10/fips-tcp-0.2.10.tgz",
    "integrity": "sha512-wO58RlNYQJLPWAAiOiVsRut9snWgH5BtViONazcz2rCkjH4KktWDp1AQKlT6IQ3e5CKU8ev1MGpNfbbdgQo5fA=="
  }
}

const directReleases = new Set([
  '@fips/core', '@fips/transport-webrtc', '@fips/transport-websocket',
  '@iris/calls', '@iris/svelte-ui', '@iris/identity', '@hashtree/core', '@hashtree/dexie',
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
