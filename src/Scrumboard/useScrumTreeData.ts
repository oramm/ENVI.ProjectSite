import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ContractsWithChildren } from "../TasksGlobal/TasksGlobalTypes";
import { TreeChange } from "../View/Resultsets/FilterableTable/FilterableTableTypes";
import { scrumContractsWithChildrenRepository } from "./ScrumboardController";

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

export function useScrumTreeData(query: object[] | undefined, fullTree = false) {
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

    function invalidateScope(change?: TreeChange) {
        const added = change && "added" in change ? change.added : undefined;
        const addedSubCaseId = added && "parentCaseId" in added && added.parentCaseId ? added.id : undefined;
        return read({ saved: true, addedSubCaseId });
    }

    // PUT może zakończyć się po zmianie filtrów. Tylko odczyt jest związany ze starym zapytaniem.
    const activeInvalidate = useRef(invalidateScope);
    useLayoutEffect(() => { activeInvalidate.current = invalidateScope; });
    const invalidate = useCallback((change?: TreeChange) => activeInvalidate.current(change), []);

    return {
        ...data,
        currentData: fullTree && data.rows?.length ? data.full : data.rows,
        invalidate,
        retry: () => void read({ saved: data.saved, addedSubCaseId: data.addedSubCaseId }),
    };
}
