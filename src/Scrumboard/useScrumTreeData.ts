import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { RepositoryDataItem, Task } from "../../Typings/bussinesTypes";
import { ContractsWithChildren } from "../TasksGlobal/TasksGlobalTypes";
import { TreeChange } from "../View/Resultsets/FilterableTable/FilterableTableTypes";
import { scrumContractsWithChildrenRepository } from "./ScrumboardController";
import { publishTaskChange, subscribeTaskChanges } from "./CurrentSprint/saveTaskField";

type Rows = ContractsWithChildren[];
type State = {
    query?: object[];
    rows?: Rows;
    full?: Rows;
    refreshing?: boolean;
    error?: boolean;
    saved?: boolean;
    addedSubCaseId?: number;
};

// Ta sama sprawa lub zadanie może wystąpić w kilku kontraktach. ID są wspólne tylko w obrębie typu.
function applyChange(rows: Rows | undefined, change: Extract<TreeChange, { id: number }>, ownerId?: number) {
    const { sectionType, id, item } = change;
    function update<T extends RepositoryDataItem>(value: T, type?: string) {
        const matches = value.id === id && (sectionType === type || (sectionType === "subcase" && type === "case"));
        return matches ? (item ? { ...value, ...item } : undefined) : value;
    }
    function updateCase<T extends { caseItem: Task["_parent"]; tasks: Task[] }>(entry: T) {
        const caseItem = update(entry.caseItem, "case");
        if (!caseItem) return [];
        const tasks = (entry.tasks ?? []).flatMap(task => {
            const next = update(task);
            if (!next || (ownerId && next !== task && next._owner?.id !== ownerId)) return [];
            return [next];
        });
        return [{ ...entry, caseItem, tasks }];
    }
    return rows?.map(row => ({
        ...row,
        contract: update(row.contract, "contract") ?? row.contract,
        milestonesWithCases: (row.milestonesWithCases ?? []).flatMap(group => {
            const milestone = update(group.milestone, "milestone");
            if (!milestone) return [];
            const casesWithTasks = (group.casesWithTasks ?? []).flatMap(updateCase).map(entry => ({
                ...entry, subCasesWithTasks: (entry.subCasesWithTasks ?? []).flatMap(updateCase),
            }));
            return [{ milestone, casesWithTasks }];
        }),
    }));
}

export function useScrumTreeData(query: object[] | undefined, fullTree = false, ownerId?: number) {
    const [state, setState] = useState<State>({});
    // Kolejny zapis może skończyć się jeszcze przed renderem poprzedniego.
    const latest = useRef<State>({});
    const sequence = useRef(0);
    const showFull = useRef(fullTree);
    const data = state.query === query ? state : {};
    function publish(next: State) {
        latest.current = next;
        setState(next);
    }

    async function read({ saved = false, fullOnly = false, addedSubCaseId }: {
        saved?: boolean;
        fullOnly?: boolean;
        addedSubCaseId?: number;
    } = {}) {
        if (!query || query !== latest.current.query) return false;
        const request = ++sequence.current;
        const current = () => sequence.current === request;
        const fetchRows = (conditions: object[]) =>
            scrumContractsWithChildrenRepository.fetchItemsFromServerPOST(conditions, undefined, { current });
        const previous = latest.current;
        publish({ ...previous, saved, addedSubCaseId, refreshing: true, error: false });
        try {
            const rows = fullOnly && previous.rows ? previous.rows : await fetchRows(query);
            if (!current()) return false;
            const full = showFull.current && rows.length
                ? await fetchRows(rows.map(c => ({ contractId: c.contract.id, statusType: "active" })))
                : undefined;
            if (!current()) return false;
            publish({ query, rows, full, addedSubCaseId });
            return true;
        } catch {
            if (current()) publish({ ...previous, saved, addedSubCaseId, refreshing: false, error: true });
            return false;
        }
    }

    useLayoutEffect(() => {
        latest.current = { query };
        void read();
        return () => {
            ++sequence.current;
            latest.current = {};
        };
    }, [query]);
    useLayoutEffect(() => {
        showFull.current = fullTree;
        const { rows, full, refreshing, error } = latest.current;
        if (fullTree && rows?.length && !full && !refreshing && !error) void read({ fullOnly: true });
    }, [fullTree]);

    function invalidateScope(change?: TreeChange, inline = false) {
        const previous = latest.current;
        if (!query || previous.query !== query) return Promise.resolve(false);
        if (change && "added" in change) {
            const { added } = change;
            const addedSubCaseId = "parentCaseId" in added && added.parentCaseId ? added.id : undefined;
            return read({ saved: true, addedSubCaseId });
        }
        if (change) {
            publish({
                ...previous,
                rows: applyChange(previous.rows, change, inline ? undefined : ownerId),
                full: applyChange(previous.full, change),
            });
            // Godziny i status zadania nie zmieniają zakresu zapytania. Starszy odczyt trzeba jednak zastąpić.
            if (inline && previous.rows && !previous.refreshing) return Promise.resolve(true);
        }
        return read({ saved: true });
    }

    // PUT może zakończyć się po zmianie filtrów. Tylko odczyt jest związany ze starym zapytaniem.
    const activeInvalidate = useRef(invalidateScope);
    useLayoutEffect(() => { activeInvalidate.current = invalidateScope; });
    const invalidate = useCallback((change?: TreeChange, inline = false) =>
        activeInvalidate.current(change, inline), []);
    useLayoutEffect(() => subscribeTaskChanges((id, patch) =>
        invalidate({ id, item: { ...patch, id } }, true)), [invalidate]);

    return {
        ...data,
        currentData: fullTree && data.rows?.length ? data.full : data.rows,
        invalidate,
        updateTask: publishTaskChange,
        retry: () => void read({ saved: data.saved, addedSubCaseId: data.addedSubCaseId }),
    };
}
