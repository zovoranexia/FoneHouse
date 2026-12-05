import path from 'node:path';

/**
 * Development convenience: load the repo-root .env when it exists. In production (Docker) the
 * variables come from the container environment and this is a no-op. Variables already present in
 * the environment always win.
 */
if (process.env.NODE_ENV !== 'production') {
  for (const candidate of [path.resolve(process.cwd(), '../../.env'), path.resolve(process.cwd(), '.env')]) {
    try {
      process.loadEnvFile(candidate);
      break;
    } catch {
      // file not present — try the next candidate
    }
  }
}
