import * as fs from "fs";
import { Context, FileSynchronizer } from "@zilliz/claude-context-core";
import { SnapshotManager } from "./snapshot.js";
import { CodebaseLockManager } from "./lockfile.js";

// Configuration from environment variables
const SYNC_INTERVAL_MS = parseInt(
  process.env.SYNC_INTERVAL_MS || '900000', // 15 min default (was 5 min)
  10
);
const ENABLE_LOCKFILE = process.env.ENABLE_SYNC_LOCKFILE !== 'false'; // true by default
const DEBOUNCE_INTERVAL_MS = 60 * 1000; // 60s minimum between syncs for same codebase

export class SyncManager {
    private context: Context;
    private snapshotManager: SnapshotManager;
    private isSyncing: boolean = false;
    private lastSyncTime: Map<string, number> = new Map(); // Track last sync time per codebase

    constructor(context: Context, snapshotManager: SnapshotManager) {
        this.context = context;
        this.snapshotManager = snapshotManager;
    }

    /**
     * Check if codebase should be debounced (synced too recently)
     * Prevents rapid repeated syncs of the same codebase
     */
    private shouldDebounce(codebasePath: string): boolean {
        const lastSync = this.lastSyncTime.get(codebasePath);

        if (!lastSync) return false;

        const timeSince = Date.now() - lastSync;

        if (timeSince < DEBOUNCE_INTERVAL_MS) {
            console.log(`[SYNC] Debouncing ${codebasePath} - synced ${Math.floor(timeSince / 1000)}s ago`);
            return true;
        }

        return false;
    }

    public async handleSyncIndex(): Promise<void> {
        const syncStartTime = Date.now();
        console.log(`[SYNC-DEBUG] handleSyncIndex() called at ${new Date().toISOString()}`);

        const indexedCodebases = this.snapshotManager.getIndexedCodebases();

        if (indexedCodebases.length === 0) {
            console.log('[SYNC] No codebases indexed. Skipping sync.');
            return;
        }

        console.log(`[SYNC-DEBUG] Found ${indexedCodebases.length} indexed codebases:`, indexedCodebases);

        if (this.isSyncing) {
            console.log('[SYNC] Instance already syncing. Skipping.');
            return;
        }

        this.isSyncing = true;
        console.log(`[SYNC-DEBUG] Starting index sync for all ${indexedCodebases.length} codebases...`);

        try {
            let totalStats = { added: 0, removed: 0, modified: 0, skipped: 0 };

            for (let i = 0; i < indexedCodebases.length; i++) {
                const codebasePath = indexedCodebases[i];
                const codebaseStartTime = Date.now();

                console.log(`[SYNC-DEBUG] [${i + 1}/${indexedCodebases.length}] Starting sync for codebase: '${codebasePath}'`);

                // Check if codebase path still exists
                try {
                    const pathExists = fs.existsSync(codebasePath);

                    if (!pathExists) {
                        console.warn(`[SYNC] Codebase path '${codebasePath}' no longer exists. Skipping sync.`);
                        totalStats.skipped++;
                        continue;
                    }
                } catch (pathError: any) {
                    console.error(`[SYNC] Error checking codebase path '${codebasePath}':`, pathError);
                    totalStats.skipped++;
                    continue;
                }

                // Check if recently synced (debounce)
                if (this.shouldDebounce(codebasePath)) {
                    totalStats.skipped++;
                    continue;
                }

                // Attempt to acquire lockfile (if enabled)
                let releaseLock: (() => Promise<void>) | null = null;

                if (ENABLE_LOCKFILE) {
                    releaseLock = await CodebaseLockManager.acquireLock(codebasePath);

                    if (!releaseLock) {
                        // Another process is syncing this codebase
                        console.log(`[SYNC] Skipping ${codebasePath} - sync in progress by another instance`);
                        totalStats.skipped++;
                        continue;
                    }
                }

                try {
                    // Perform sync (this instance is leader)
                    console.log(`[SYNC-DEBUG] Calling context.reindexByChange() for '${codebasePath}'`);
                    const stats = await this.context.reindexByChange(codebasePath);
                    const codebaseElapsed = Date.now() - codebaseStartTime;

                    console.log(`[SYNC-DEBUG] Reindex stats for '${codebasePath}':`, stats);

                    totalStats.added += stats.added;
                    totalStats.removed += stats.removed;
                    totalStats.modified += stats.modified;

                    // Record sync time for debouncing
                    this.lastSyncTime.set(codebasePath, Date.now());

                    if (stats.added > 0 || stats.removed > 0 || stats.modified > 0) {
                        console.log(`[SYNC] ✓ ${codebasePath}: +${stats.added} -${stats.removed} ~${stats.modified} (${codebaseElapsed}ms)`);
                    } else {
                        console.log(`[SYNC] ✓ ${codebasePath}: No changes (${codebaseElapsed}ms)`);
                    }

                } catch (error: any) {
                    const codebaseElapsed = Date.now() - codebaseStartTime;
                    console.error(`[SYNC] Error syncing ${codebasePath} after ${codebaseElapsed}ms:`, error.message);

                    if (error.message && error.message.includes('Failed to query Milvus')) {
                        // Collection maybe deleted manually, delete the snapshot file
                        await FileSynchronizer.deleteSnapshot(codebasePath);
                    }

                    // Continue with next codebase even if one fails

                } finally {
                    // Release lock
                    if (releaseLock) {
                        try {
                            await releaseLock();
                        } catch (error) {
                            console.warn(`[LOCK] Error releasing lock: ${error}`);
                        }
                    }
                }
            }

            const totalElapsed = Date.now() - syncStartTime;
            console.log(`[SYNC] Completed: +${totalStats.added} -${totalStats.removed} ~${totalStats.modified} (skipped: ${totalStats.skipped}) in ${totalElapsed}ms`);

        } catch (error: any) {
            const totalElapsed = Date.now() - syncStartTime;
            console.error(`[SYNC-DEBUG] Error during index sync after ${totalElapsed}ms:`, error);
            console.error(`[SYNC-DEBUG] Error stack:`, error.stack);
        } finally {
            this.isSyncing = false;
            const totalElapsed = Date.now() - syncStartTime;
            console.log(`[SYNC-DEBUG] handleSyncIndex() finished at ${new Date().toISOString()}, total duration: ${totalElapsed}ms`);
        }
    }

    public startBackgroundSync(): void {
        console.log('[SYNC-DEBUG] startBackgroundSync() called');
        console.log(`[SYNC-DEBUG] Sync interval: ${SYNC_INTERVAL_MS / 1000}s (${SYNC_INTERVAL_MS / 60000}min)`);
        console.log(`[SYNC-DEBUG] Lockfile coordination: ${ENABLE_LOCKFILE ? 'ENABLED' : 'DISABLED'}`);

        // Execute initial sync immediately after a short delay to let server initialize
        console.log('[SYNC-DEBUG] Scheduling initial sync in 5 seconds...');
        setTimeout(async () => {
            console.log('[SYNC-DEBUG] Executing initial sync after server startup');
            try {
                await this.handleSyncIndex();
            } catch (error) {
                const errorMessage = error instanceof Error ? error.message : String(error);
                if (errorMessage.includes('Failed to query collection')) {
                    console.log('[SYNC-DEBUG] Collection not yet established, this is expected for new cluster users. Will retry on next sync cycle.');
                } else {
                    console.error('[SYNC-DEBUG] Initial sync failed with unexpected error:', error);
                    throw error;
                }
            }
        }, 5000); // Initial sync after 5 seconds

        // Periodically check for file changes and update the index
        console.log(`[SYNC-DEBUG] Setting up periodic sync every ${SYNC_INTERVAL_MS / 1000}s`);
        const syncInterval = setInterval(() => {
            console.log('[SYNC-DEBUG] Executing scheduled periodic sync');
            this.handleSyncIndex();
        }, SYNC_INTERVAL_MS); // configurable interval, default 15 minutes

        console.log('[SYNC-DEBUG] Background sync setup complete. Interval ID:', syncInterval);
    }
} 