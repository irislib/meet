import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDeployWorkerAssetsCli } from '@iris/release-tools/deployWorkerAssets';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, '..');

runDeployWorkerAssetsCli({
  appDir,
  extendConfig(config) {
    delete config.assets.run_worker_first;
    return config;
  },
}).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
