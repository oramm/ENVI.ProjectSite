import { useEffect, useState } from "react";
import { ContractsWithChildren } from "../TasksGlobal/TasksGlobalTypes";
import { scrumContractsWithChildrenRepository } from "./ScrumboardController";

// Tożsamość zapytania obejmuje również kolejne wejście w A po A → B → A.
export function useScrumTreeData(query: object[] | undefined, enabled = true) {
    const [loaded, setLoaded] = useState<{ query: object[]; rows: ContractsWithChildren[] }>();
    const rows = loaded?.query === query ? loaded?.rows : undefined;
    useEffect(() => {
        if (!enabled || !query || rows) return;
        let active = true;
        const current = () => active;
        scrumContractsWithChildrenRepository.fetchItemsFromServerPOST(query, undefined, { current }).then(result => {
            if (active) setLoaded({ query, rows: result });
        });
        return () => { active = false; };
    }, [query, enabled, rows]);
    return rows;
}
