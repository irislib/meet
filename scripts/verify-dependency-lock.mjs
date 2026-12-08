import { readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
const lockfile = await readFile(new URL('pnpm-lock.yaml', root), 'utf8')

const releases = {
  "@fips/core": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.72/fips-core-0.0.67.tgz",
    "integrity": "sha512-PjwLk/J/wxOjZ3woP5THeRLv5lkttE+B780NHvG5EQQ/hfj0opMUhAH29duZfYUIFkMQtZbPjpZEjyx+h9Ouxg=="
  },
  "@fips/transport-webrtc": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.72/fips-transport-webrtc-0.0.71.tgz",
    "integrity": "sha512-ufgkcdwBEX+zbvR+7PQoiwyeeqTN4GRukIWVThUipaLM3fTwU/gjWNn/2ns71xnJhsdlWIw90q22zrEwr8P9fA=="
  },
  "@fips/transport-websocket": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.72/fips-transport-websocket-0.0.25.tgz",
    "integrity": "sha512-NCNR03ugailWaXod6DAPxzqakRpqRWSjjYh/B7EVABfKJpncbPBFaHtfJQ1G8toVnML9ZkP4/JfpuaDOQlILhw=="
  },
  "@iris/calls": {
    "url": "https://github.com/mmalmi/iris-kit/releases/download/runtime-v0.2.38/iris-calls-0.1.3.tgz",
    "integrity": "sha512-gVLA7HHWuXOWGxNyIEmXOz5G4k27o1G90PG20y6XiA1iZ8oUMa8nSEW8YkIjMnZsgo+Gkq/QCehJQR8myn/JrQ=="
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
    "url": "https://github.com/mmalmi/iris-kit/releases/download/runtime-v0.2.31/iris-identity-0.6.0.tgz",
    "integrity": "sha512-I9E9zdLpQxXz/iSDrsWVQnzYtug7rdqh8lvik73Xigyjv8ukZzMyFlMGCr9jrSIUTe685u4cWBog2XNH8Eyv+g=="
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
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.75/hashtree-worker-0.4.44.tgz",
    "integrity": "sha512-EyQZZtjahmk8rYtry1ZA8gxtd622vT3LQLkYKxRprfVUFQKweONpqwwD9bB1mOOUVVN+jFYywpp716Wf0CbSfg=="
  },
  "nostr-pubsub": {
    "url": "https://github.com/mmalmi/nostr-pubsub/releases/download/nostr-pubsub-ts-v0.5.52/nostr-pubsub-0.5.52.tgz",
    "integrity": "sha512-qwGxw9bL5W/5ialE9owQuBQoKytdluwMKoIbWXTjaxXBXLKn4xPMNJpzI1NgiEEJM2pb/e66XjAJlvGqev60cQ=="
  },
  "nostr-social-graph": {
    "url": "https://github.com/mmalmi/nostr-social-graph/releases/download/v4.4.0/nostr-social-graph-4.4.0.tgz",
    "integrity": "sha512-4Z1SxNx4oD4yWIaJbWksdgPixjNDj8keQlbi5UdsnHR9sT71EWpJtaLh2BTkng1WvemSU846WjZHzSB4X6xqgw=="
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
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.71/hashtree-nostr-0.2.15.tgz",
    "integrity": "sha512-/aMg17PV6wyOK0Swerd9FJr9idI65FFChSfHHK9HICZfgvJMhbHlFUXdAKizX9fECEA+Dw+AHVtrKvWBOPImLQ=="
  },
  "@hashtree/nostr-pubsub": {
    "url": "https://github.com/mmalmi/hashtree/releases/download/hashtree-ts-runtime-v0.5.75/hashtree-nostr-pubsub-0.1.22.tgz",
    "integrity": "sha512-IrnhcDe1FsrU7pTn1HR8TnyeE26cd1SRjRY7lcMhCSZgrnrw9f/Dn8C9qiHuJODYZumEy3F3fT0AZW4bDjf4zA=="
  },
  "@fips/browser": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.72/fips-browser-0.0.32.tgz",
    "integrity": "sha512-julMUV/XkRKPgroc+Cw3D1ryDlmUZMUEwxOzNfR5D6qM6x0RmYcH0/83eMnvHGOCu9VDErhlhw2R4+e/U31nig=="
  },
  "@fips/transport-ethernet": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.72/fips-transport-ethernet-0.0.49.tgz",
    "integrity": "sha512-Y5Feirs3dyTI21jRhw8t5h286bRJPua7GPw3WDnHVptQRVlDKlT/3n98UurQ0Ml3xydxs3iRJjHyd0fSSm650w=="
  },
  "@fips/transport-memory": {
    "url": "https://github.com/mmalmi/fips-ts/releases/download/runtime-v0.0.72/fips-transport-memory-0.0.27.tgz",
    "integrity": "sha512-MiXL8U35PSPLZ75d/HmkmFUFUS3Vw2cxZqHjyPO/msPNsZiNHhGR9V30R0GOzg1w7erD71C8nZNVH1kMkRbKaQ=="
  },
  "@fips/tcp": {
    "url": "https://github.com/mmalmi/fips-tcp/releases/download/fips-tcp-ts-v0.2.9/fips-tcp-0.2.9.tgz",
    "integrity": "sha512-Nw4UVlH20mUXZSN0I5YcilDMA3zaYKx+etTx0+RNm1xCiwlFKnbP0yfqd4eygZWhxbQj1TFC5nFhS6xsMJ2N/w=="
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
