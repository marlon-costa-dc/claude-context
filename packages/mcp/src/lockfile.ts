import lockfile from 'proper-lockfile';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';

/**
 * Metadata stored in lock file for monitoring and debugging
 */
export interface LockMetadata {
  pid: number;
  hostname: string;
  codebasePath: string;
  acquiredAt: string;
  instanceId: string;
}

/**
 * CodebaseLockManager: Filesystem-based cross-process lock management
 *
 * Provides atomic lock acquisition for preventing concurrent sync operations
 * on the same codebase across multiple MCP server instances.
 */
export class CodebaseLockManager {
  private static LOCK_DIR = path.join(os.homedir(), '.context', 'locks');
  private static LOCK_OPTIONS = {
    stale: 5 * 60 * 1000,      // 5 min max hold time
    retries: 0,                 // No retries (fail fast)
    realpath: false,            // Allow symbolic links
    update: 30 * 1000           // Heartbeat every 30s for long operations
  };

  /**
   * Attempt to acquire an exclusive lock for codebase sync
   *
   * Returns: A release function if lock was acquired successfully
   *          null if another process already holds the lock
   *
   * @param codebasePath - Absolute path to the codebase to lock
   * @returns Release function or null if lock is already held
   */
  static async acquireLock(
    codebasePath: string
  ): Promise<(() => Promise<void>) | null> {
    const lockPath = this.getLockPath(codebasePath);

    // Ensure lock directory exists with proper permissions
    try {
      await fs.mkdir(this.LOCK_DIR, { recursive: true });
    } catch (error: any) {
      if (error.code !== 'EEXIST') {
        console.error(`[LOCK] Failed to create lock directory: ${error.message}`);
        throw error;
      }
    }

    try {
      // Acquire lock atomically using proper-lockfile
      const release = await lockfile.lock(lockPath, this.LOCK_OPTIONS);

      // Write metadata for monitoring and debugging
      await this.writeLockMetadata(lockPath, codebasePath);

      console.log(`[LOCK] ✓ Acquired sync lock for ${codebasePath}`);

      // Return wrapper function that cleans up metadata on release
      return async () => {
        try {
          await this.removeLockMetadata(lockPath);
        } catch (error) {
          // Continue even if metadata removal fails
          console.warn(`[LOCK] Warning: Failed to remove lock metadata: ${error}`);
        }

        await release();
        console.log(`[LOCK] ✓ Released sync lock for ${codebasePath}`);
      };

    } catch (error: any) {
      if (error.code === 'ELOCKED') {
        // Another process holds the lock - this is normal (not an error)
        return null;
      }
      // Unexpected error
      console.error(`[LOCK] Error acquiring lock: ${error.message}`);
      throw error;
    }
  }

  /**
   * Get the filesystem path for a lock file based on codebase path
   * Uses MD5 hash of absolute path to ensure unique lock files
   */
  private static getLockPath(codebasePath: string): string {
    const absolutePath = path.resolve(codebasePath);
    const hash = crypto.createHash('md5')
      .update(absolutePath)
      .digest('hex');
    return path.join(this.LOCK_DIR, `${hash}.lock`);
  }

  /**
   * Write lock metadata file for monitoring
   * Metadata includes PID, timestamp, and codebase path for daemon monitoring
   */
  private static async writeLockMetadata(
    lockPath: string,
    codebasePath: string
  ): Promise<void> {
    const metadata: LockMetadata = {
      pid: process.pid,
      hostname: os.hostname(),
      codebasePath,
      acquiredAt: new Date().toISOString(),
      instanceId: `mcp-${process.pid}`
    };

    const metadataPath = lockPath + '.meta';
    const metadataJson = JSON.stringify(metadata, null, 2);

    try {
      await fs.writeFile(metadataPath, metadataJson, 'utf-8');
    } catch (error: any) {
      console.warn(`[LOCK] Failed to write lock metadata: ${error.message}`);
      // Continue even if metadata write fails
    }
  }

  /**
   * Remove lock metadata file when lock is released
   */
  private static async removeLockMetadata(lockPath: string): Promise<void> {
    const metadataPath = lockPath + '.meta';

    try {
      await fs.unlink(metadataPath);
    } catch (error: any) {
      // Ignore if metadata file doesn't exist
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }
  }
}
