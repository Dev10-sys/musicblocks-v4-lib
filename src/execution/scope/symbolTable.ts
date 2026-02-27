import { ContextManager } from './context';

// -- types ----------------------------------------------------------------------------------------

import type { TData, TDataName } from '../../@types/data';
import type { IVariable } from '../../@types/execution';

import type {
    IContextStack,
    ISymbolTableManager,
    ISymbolTableStack,
    TSymbolEntry,
    TSymbolTableKeyMap,
} from '../../@types/scope';

// -- public classes -------------------------------------------------------------------------------

/**
 * @class
 * Defines a `Symbol Table` stack.
 * @description
 * A symbol table stack handles the creation, querying, and removal of individual symbol table
 * frames.
 */
export class SymbolTableStack implements ISymbolTableStack {
    /** Corresponding context stack instance. */
    private _contextStack: IContextStack<TSymbolTableKeyMap>;

    // == public ===========================================

    /**
     * @constructor
     * Creates a new symbol table stack instance.
     * @param contextStack corresponding context stack instance
     */
    constructor(contextStack: IContextStack<TSymbolTableKeyMap>) {
        this._contextStack = contextStack;
    }

    public get symbolTableID(): string {
        return this._contextStack.contextID;
    }

    /**
     * @todo Revisit choice.
     * Currently overwrites symbol if already existing in same frame.
     * Mechanism doesn't yet exist to check if symbol already exists in same frame.
     * Perhaps separate add and update functions?
     * In which case add throws error if symbol already exists.
     */
    public addSymbol(
        name: string,
        entry: TSymbolEntry<unknown>,
        scope: 'local' | 'global' = 'local'
    ): void {
        const keyMap: TSymbolTableKeyMap =
            scope === 'local'
                ? this._contextStack.contextLocalKeyMap
                : this._contextStack.contextGlobalKeyMap;

        const newKeyMap: TSymbolTableKeyMap = { ...keyMap };
        newKeyMap[name] = entry;
        if (scope === 'local') {
            this._contextStack.contextLocalKeyMap = { ...newKeyMap };
        } /* if (scope === 'global') */ else {
            this._contextStack.contextGlobalKeyMap = { ...newKeyMap };
        }
    }

    public getSymbol(
        name: string,
        scope: 'local' | 'global' = 'local'
    ): TSymbolEntry<unknown> | undefined {
        const keyMap: TSymbolTableKeyMap =
            scope === 'local'
                ? this._contextStack.contextLocalKeyMap
                : this._contextStack.contextGlobalKeyMap;

        return name in keyMap ? keyMap[name] : undefined;
    }

    public removeSymbol(name: string, scope: 'local' | 'global' = 'local'): void {
        const keyMap: TSymbolTableKeyMap =
            scope === 'local'
                ? this._contextStack.contextLocalKeyMap
                : this._contextStack.contextGlobalKeyMap;

        if (!(name in keyMap)) {
            throw Error(`InvalidSymbolError: Symbol "${name}" doesn't exist`);
        }

        const newKeyMap: TSymbolTableKeyMap = { ...keyMap };
        delete newKeyMap[name];
        if (scope === 'local') {
            this._contextStack.contextLocalKeyMap = { ...newKeyMap };
        } /* if (scope === 'global') */ else {
            this._contextStack.contextGlobalKeyMap = { ...newKeyMap };
        }
    }

    public listSymbols(): TSymbolTableKeyMap;
    public listSymbols(orderBy: 'name'): TSymbolTableKeyMap;
    public listSymbols(orderBy: 'type'): { [type: string]: TSymbolTableKeyMap };
    public listSymbols(
        orderBy: 'name' | 'type' = 'name'
    ): TSymbolTableKeyMap | { [type: string]: TSymbolTableKeyMap } {
        if (orderBy === 'name') return this._contextStack.contextLocalKeyMap;

        const tableByType: { [type: string]: TSymbolTableKeyMap } = {};
        Object.entries(this._contextStack.contextLocalKeyMap).forEach(([name, entry]) => {
            if (!(entry.type in tableByType)) tableByType[entry.type] = {};
            tableByType[entry.type][name] = entry;
        });

        return tableByType;
    }

    public pushFrame(): void {
        this._contextStack.pushFrame();
    }

    public popFrame(): void {
        this._contextStack.popFrame();
    }
}

/**
 * @class
 * Defines a `Symbol Table` manager.
 * @description
 * Manages different symbol table stack instances; consider each symbol table stack to be a scope
 * root inside the global symbol table scope. This also provides access to the global symbols.
 */
export class SymbolTableManager implements ISymbolTableManager {
    /** Corresponding context manager instance. */
    private _contextManager: ContextManager<TSymbolTableKeyMap>;
    /** Stores the symbol table stack instances by ID. */
    private _symbolTableMap: { [symbolTableID: string]: ISymbolTableStack } = {};

    private _globalVariableTable: {
        [dataType: string]: { [variable: string]: IVariable };
    } = {};

    private _processVariableTable: {
        [process: string]: {
            [dataType: string]: { [variable: string]: IVariable };
        };
    } = {};

    private _routineVariableTable: {
        [routine: string]: {
            [dataType: string]: { [variable: string]: IVariable };
        };
    } = {};

    // == private ==========================================

    private _queryVariableTable(
        table: { [dataType: string]: { [variable: string]: IVariable } },
        variable: string,
        dataType?: TDataName
    ): IVariable | null {
        if (dataType === undefined) {
            let found: IVariable | null = null;
            for (const typeKey in table) {
                if (variable in table[typeKey]) {
                    if (found !== null) {
                        throw Error(
                            `AmbiguousVariableError: Variable "${variable}" exists under multiple data types`
                        );
                    }
                    found = table[typeKey][variable];
                }
            }
            return found;
        }

        return dataType in table && variable in table[dataType] ? table[dataType][variable] : null;
    }

    // == public ===========================================

    /**
     * @constructor
     * Creates a symbol table manager instance.
     */
    constructor() {
        this._contextManager = new ContextManager<TSymbolTableKeyMap>({});
    }

    public createSymbolTableStack(): ISymbolTableStack {
        const context = this._contextManager.createContextStack();
        const symbolTable = new SymbolTableStack(context);

        this._symbolTableMap[context.contextID] = symbolTable;

        return symbolTable;
    }

    public getSymbolTableStack(symbolTableStackID: string): ISymbolTableStack {
        try {
            const context = this._contextManager.getContextStack(symbolTableStackID);
            return this._symbolTableMap[context.contextID];
        } catch (_) {
            throw Error(
                `InvalidAccessError: Symbol Table stack with ID "${symbolTableStackID}" doesn't exist`
            );
        }
    }

    public removeSymbolTableStack(symbolTableStackID: string): void {
        try {
            this._contextManager.removeContextStack(symbolTableStackID);
        } catch (_) {
            throw Error(
                `InvalidAccessError: Symbol Table stack with ID "${symbolTableStackID}" doesn't exist`
            );
        }
    }

    public addGlobalSymbol(name: string, entry: TSymbolEntry<unknown>): void {
        const newKeyMap: TSymbolTableKeyMap = { ...this._contextManager.contextGlobalKeyMap };
        newKeyMap[name] = entry;
        this._contextManager.updateContextGlobalKeyMap({ ...newKeyMap });
    }

    public getGlobalSymbol(name: string): TSymbolEntry<unknown> | undefined {
        return name in this._contextManager.contextGlobalKeyMap
            ? this._contextManager.contextGlobalKeyMap[name]
            : undefined;
    }

    public removeGlobalSymbol(name: string): void {
        if (!(name in this._contextManager.contextGlobalKeyMap)) {
            throw Error(`InvalidSymbolError: Symbol "${name}" doesn't exist`);
        }

        const newKeyMap: TSymbolTableKeyMap = { ...this._contextManager.contextGlobalKeyMap };
        delete newKeyMap[name];
        this._contextManager.updateContextGlobalKeyMap({ ...newKeyMap });
    }

    public listGlobalSymbols(): TSymbolTableKeyMap;
    public listGlobalSymbols(orderBy: 'name'): TSymbolTableKeyMap;
    public listGlobalSymbols(orderBy: 'type'): { [type: string]: TSymbolTableKeyMap };
    public listGlobalSymbols(
        orderBy: 'name' | 'type' = 'name'
    ): TSymbolTableKeyMap | { [type: string]: TSymbolTableKeyMap } {
        if (orderBy === 'name') return this._contextManager.contextGlobalKeyMap;

        const tableByType: { [type: string]: TSymbolTableKeyMap } = {};
        Object.entries(this._contextManager.contextGlobalKeyMap).forEach(([name, entry]) => {
            if (!(entry.type in tableByType)) tableByType[entry.type] = {};
            tableByType[entry.type][name] = entry;
        });

        return tableByType;
    }

    public addGlobalVariable(variable: string, dataType: TDataName, value: TData): void {
        if (!(dataType in this._globalVariableTable)) {
            this._globalVariableTable[dataType] = {};
        }

        this._globalVariableTable[dataType][variable] = {
            dataType,
            value,
        };
    }

    public getGlobalVariable(variable: string, dataType?: TDataName): IVariable | null {
        return this._queryVariableTable(this._globalVariableTable, variable, dataType);
    }

    public addProcessVariable(
        process: string,
        variable: string,
        dataType: TDataName,
        value: TData
    ): void {
        if (!(process in this._processVariableTable)) {
            this._processVariableTable[process] = {};
        }

        if (!(dataType in this._processVariableTable[process])) {
            this._processVariableTable[process][dataType] = {};
        }

        this._processVariableTable[process][dataType][variable] = {
            dataType,
            value,
        };
    }

    public getProcessVariable(
        variable: string,
        process: string,
        dataType?: TDataName
    ): IVariable | null {
        if (!(process in this._processVariableTable)) return null;

        return this._queryVariableTable(this._processVariableTable[process], variable, dataType);
    }

    public addRoutineVariable(
        routine: string,
        variable: string,
        dataType: TDataName,
        value: TData
    ): void {
        if (!(routine in this._routineVariableTable)) {
            this._routineVariableTable[routine] = {};
        }

        if (!(dataType in this._routineVariableTable[routine])) {
            this._routineVariableTable[routine][dataType] = {};
        }

        this._routineVariableTable[routine][dataType][variable] = {
            dataType,
            value,
        };
    }

    public getRoutineVariable(
        variable: string,
        routine: string,
        dataType?: TDataName
    ): IVariable | null {
        if (!(routine in this._routineVariableTable)) return null;

        return this._queryVariableTable(this._routineVariableTable[routine], variable, dataType);
    }

    public reset(): void {
        this._contextManager.reset();
        this._globalVariableTable = {};
        this._processVariableTable = {};
        this._routineVariableTable = {};
    }
}
