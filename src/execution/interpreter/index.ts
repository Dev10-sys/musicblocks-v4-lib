import { addGlobalSymbol, getGlobalSymbol } from '../scope';
import {
    setPCOverride,
    clearPCOverride,
    setExecutionItem,
    getNextElement,
    invokeRoutineByNodeID,
} from '../parser';
import { CooperativeScheduler } from '../scheduler';
import { getExecutionMonitor } from '../monitor';

import {
    ElementData,
    ElementExpression,
    ElementArgument,
} from '../../syntax/elements/elementArgument';
import { ElementStatement, ElementBlock } from '../../syntax/elements/elementInstruction';

import type { TData, TDataName } from '../../@types/data';
import type { IVariable, TPCOverride, IParsedElement } from '../../@types/execution';
import type { IContext, ISymbolTable } from '../../@types/scope';

export interface IExecutionScope {
    context: IContext<Record<string, unknown>>;
    symbolTable: ISymbolTable;
}

// -- public functions -----------------------------------------------------------------------------

/**
 * Adds a new variable entry to the symbol table.
 * @param variable name of the variable
 * @param dataType data type of the variable
 * @param value value of the variable
 */
export function declareVariable(variable: string, dataType: 'number', value: number): void;
export function declareVariable(variable: string, dataType: 'string', value: string): void;
export function declareVariable(variable: string, dataType: 'boolean', value: boolean): void;
export function declareVariable(variable: string, dataType: TDataName, value: TData): void {
    addGlobalSymbol(variable, {
        type: dataType,
        data: { value },
    });
}

/**
 * Fetches a variable entry from the symbol table.
 * @param variable name of the variable
 * @returns the variable entry if present, else `null`
 */
export function queryVariable(variable: string): IVariable | null {
    const { type, data } = getGlobalSymbol(variable)!;
    return {
        dataType: type as TDataName,
        value: (data as { value: TData }).value,
    };
}

/**
 * Sets a program counter override signal for the current execution item.
 * @param signal program counter override signal
 */
export function overrideProgramCounter(signal: TPCOverride): void {
    setPCOverride(signal);
}

/**
 * Clears any program counter override signal for the current execution item.
 */
export function releaseProgramCounter(): void {
    clearPCOverride();
}

/**
 * Invokes a routine by its node ID for the current execution item.
 * @param routineNodeID syntax tree node ID of the routine
 * @returns `true` if routine exists, else `false`
 */
export function invokeRoutine(routineNodeID: string): boolean {
    return invokeRoutineByNodeID(routineNodeID);
}

/**
 * Runs a process, routine, or crumb stack from start to end.
 * @param nodeID syntax tree node ID of the starting node
 */
export function run(nodeID: string, scope: IExecutionScope): void {
    const task = createExecutionTask(nodeID, scope);
    while (task.step());
}

/**
 * Runs a process, routine, or crumb stack asynchronously using the cooperative scheduler.
 * @param nodeID syntax tree node ID of the starting node
 * @param scope execution scope
 * @param options scheduler options
 */
export async function runAsync(
    nodeID: string,
    scope: IExecutionScope,
    options?: { quantum?: number; yieldStrategy?: 'timeout' | 'microtask' }
): Promise<void> {
    const scheduler = new CooperativeScheduler();
    const task = createExecutionTask(nodeID, scope);

    scheduler.addTask({ id: nodeID, runStep: task.step });

    getExecutionMonitor()?.emit('onStateChange', { state: 'running', activeNodeID: nodeID });

    try {
        await scheduler.run(options);
    } finally {
        getExecutionMonitor()?.emit('onStateChange', {
            state: 'completed',
            activeNodeID: nodeID,
        });
    }
}

/**
 * Runs multiple processes or routines concurrently using the cooperative scheduler.
 * @param runs list of nodes and scopes to run
 * @param options scheduler options
 */
export async function runConcurrent(
    runs: { nodeID: string; scope: IExecutionScope }[],
    options?: { quantum?: number; yieldStrategy?: 'timeout' | 'microtask' }
): Promise<void> {
    const scheduler = new CooperativeScheduler();

    runs.forEach(({ nodeID, scope }) => {
        const task = createExecutionTask(nodeID, scope);
        scheduler.addTask({ id: nodeID, runStep: task.step });
    });

    getExecutionMonitor()?.emit('onStateChange', {
        state: 'running',
        activeNodeID: null,
    });

    try {
        await scheduler.run(options);
    } finally {
        getExecutionMonitor()?.emit('onStateChange', {
            state: 'completed',
            activeNodeID: null,
        });
    }
}

// -- private functions ----------------------------------------------------------------------------

function createExecutionTask(nodeID: string, scope: IExecutionScope): { step: () => boolean } {
    abstract class ElementDataCover extends ElementData<TData> {
        abstract evaluate(scope: IExecutionScope): void;
    }

    abstract class ElementExpressionCover extends ElementExpression<TData> {
        abstract evaluate(scope: IExecutionScope, params: { [key: string]: TData }): void;
    }

    setExecutionItem(nodeID);

    const memo: { [key: string]: TData } = {};
    const monitor = getExecutionMonitor();

    return {
        step: () => {
            let element: IParsedElement | null = null;
            try {
                element = getNextElement();

                if (element === null) {
                    return false;
                }

                monitor?.emit('beforeExecute', { node: element });

                const { instance, type, marker } = element;
                if (type === 'Argument') {
                    if (instance instanceof ElementDataCover) {
                        instance.evaluate(scope);
                    } /* instance instanceof ElementExpressionCover */ else {
                        (instance as ElementExpressionCover).evaluate(scope, memo);
                    }

                    const value = (instance as unknown as ElementArgument<TData>).value;

                    if (marker !== null) {
                        memo[marker] = value;
                    }
                } else {
                    if (instance instanceof ElementStatement) {
                        instance.onVisit(scope, memo);
                    } /* instance instanceof ElementBlock */ else {
                        if (marker !== '__rollback__') {
                            (instance as ElementBlock).onVisit(scope, memo);
                        } else {
                            (instance as ElementBlock).onExit(scope, {});
                        }
                    }
                }

                monitor?.emit('afterExecute', { node: element });

                return true;
            } catch (error: unknown) {
                monitor?.emit('onError', { node: element, error });
                return false;
            }
        },
    };
}
