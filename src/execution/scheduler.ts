export interface IScheduledTask {
    id: string;
    runStep: () => boolean;
}

export class CooperativeScheduler {
    private _queue: IScheduledTask[] = [];
    private _cursor = 0;

    public addTask(task: IScheduledTask): void {
        this._queue.push(task);
    }

    public get size(): number {
        return this._queue.length;
    }

    public step(): boolean {
        if (this._queue.length === 0) return false;

        this._cursor %= this._queue.length;

        const task = this._queue[this._cursor];
        const keep = task.runStep();

        if (!keep) {
            this._queue.splice(this._cursor, 1);
            if (this._cursor >= this._queue.length) {
                this._cursor = 0;
            }
        } else {
            this._cursor = (this._cursor + 1) % this._queue.length;
        }

        return this._queue.length > 0;
    }

    public async run(options?: {
        quantum?: number;
        yieldStrategy?: 'timeout' | 'microtask';
    }): Promise<void> {
        const quantum = Math.max(1, options?.quantum ?? 16);
        const yieldStrategy = options?.yieldStrategy ?? 'timeout';

        while (this._queue.length > 0) {
            let slice = 0;

            while (slice < quantum && this._queue.length > 0) {
                this.step();
                slice++;
            }

            if (this._queue.length === 0) break;

            if (yieldStrategy === 'microtask') {
                await Promise.resolve();
            } else {
                await new Promise<void>((resolve) => setTimeout(resolve, 0));
            }
        }
    }
}
