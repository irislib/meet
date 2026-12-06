declare module '@iris/release-tools/hashtreePaths' {
  export interface HashtreePathsOptions {
    cargoFallback?: boolean;
    env?: Record<string, string | undefined>;
  }

  export interface NativePublishOptions {
    dryRun?: boolean;
    env?: Record<string, string | undefined>;
  }

  export interface HashtreePaths {
    appDir: string;
    repoRoot: string;
    workspaceRoot: string;
    resolveHashtreeRepoRoot(): string | null;
    resolveHashtreeRustDir(): string | null;
    resolveHashtreeCiDir(): string | null;
    resolveReferenceFile(...segments: string[]): string;
    resolveScreensDir(): string;
    resolveHtreeCommand(...args: string[]): string[];
    resolveNativePublishCommand(
      distDir: string,
      treeName: string,
      options?: NativePublishOptions,
    ): string[];
  }

  export function createHashtreePaths(
    appDir: string,
    options?: HashtreePathsOptions,
  ): HashtreePaths;
}

declare module '@iris/release-tools/staticAssetsWorker' {
  export type WorkerRequest = Request & { cf?: { tlsVersion?: string } };

  export function forwardedScheme(request: Request): string;
  export function shouldRedirectToHttps(request: WorkerRequest, url: URL): boolean;
  export function isFingerprintedAsset(pathname: string): boolean;
  export function applyWorkerHeaders(
    response: Response,
    securityHeaders?: ReadonlyArray<readonly [string, string]>,
    options?: { immutable?: boolean },
  ): Response;
}
