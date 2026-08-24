declare module 'proper-lockfile' {
    interface LockOptions {
        stale?: number;
        retries?: number;
        realpath?: boolean;
        update?: number;
    }

    export function lock(
        file: string,
        options?: LockOptions
    ): Promise<() => Promise<void>>;

    export function unlock(file: string): Promise<void>;

    export function check(file: string): Promise<boolean>;
}
