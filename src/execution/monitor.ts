import type { IParsedElement } from '../@types/execution';

export type TExecutionState = 'idle' | 'running' | 'paused' | 'completed';

export class ExecutionMonitor {
    private _before: ((p: { node: IParsedElement }) => void)[] = [];
    private _after: ((p: { node: IParsedElement }) => void)[] = [];
    private _error: ((p: { node: IParsedElement | null; error: unknown }) => void)[] = [];
    private _state: ((p: { state: TExecutionState; activeNodeID: string | null }) => void)[] = [];

    public on(
        event: 'beforeExecute' | 'afterExecute' | 'onError' | 'onStateChange',
        listener: (payload: unknown) => void
    ): () => void {
        const map: Record<
            'beforeExecute' | 'afterExecute' | 'onError' | 'onStateChange',
            Array<(payload: unknown) => void>
        > = {
            beforeExecute: this._before as unknown as Array<(payload: unknown) => void>,
            afterExecute: this._after as unknown as Array<(payload: unknown) => void>,
            onError: this._error as unknown as Array<(payload: unknown) => void>,
            onStateChange: this._state as unknown as Array<(payload: unknown) => void>,
        };

        map[event].push(listener);

        return () => {
            const arr = map[event];
            const idx = arr.indexOf(listener);
            if (idx !== -1) arr.splice(idx, 1);
        };
    }

    public emit(
        event: 'beforeExecute' | 'afterExecute' | 'onError' | 'onStateChange',
        payload: unknown
    ): void {
        const map: Record<
            'beforeExecute' | 'afterExecute' | 'onError' | 'onStateChange',
            Array<(payload: unknown) => void>
        > = {
            beforeExecute: this._before as unknown as Array<(payload: unknown) => void>,
            afterExecute: this._after as unknown as Array<(payload: unknown) => void>,
            onError: this._error as unknown as Array<(payload: unknown) => void>,
            onStateChange: this._state as unknown as Array<(payload: unknown) => void>,
        };

        map[event].forEach((l) => l(payload));
    }
}

let _monitor: ExecutionMonitor | null = null;

export function setExecutionMonitor(m: ExecutionMonitor | null): void {
    _monitor = m;
}

export function getExecutionMonitor(): ExecutionMonitor | null {
    return _monitor;
}
