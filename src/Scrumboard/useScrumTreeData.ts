import { useCallback, useEffect, useState } from "react";
import { ContractsWithChildren } from "../TasksGlobal/TasksGlobalTypes";
import { scrumContractsWithChildrenRepository } from "./ScrumboardController";

// Tożsamość zapytania obejmuje również kolejne wejście w A po A → B → A.
export function useScrumTreeData(query: object[] | undefined, enabled = true, scope = query) {
    const [loaded, setLoaded] = useState<{
        revision: number;
        scope: object[];
        query: object[];
        rows: ContractsWithChildren[];
    }>();
    const [revision, setRevision] = useState(0);
    const invalidate = useCallback((discard = false) => {
        // Po DELETE repozytorium nie ma już obiektu, więc nie udostępniaj starego wiersza.
        if (discard) setLoaded(undefined);
        setRevision(value => value + 1);
    }, []);
    // Przy ponowieniu dla tej samej osoby/umowy nie demontuj otwartych gałęzi.
    const rows = loaded?.scope === scope ? loaded?.rows : undefined;
    useEffect(() => {
        if (!enabled || !query || !scope) {
            if (loaded && loaded.query !== query) setLoaded(undefined);
            return;
        }
        if (loaded?.query === query && loaded.revision === revision) return;
        let active = true;
        const current = () => active;
        scrumContractsWithChildrenRepository.fetchItemsFromServerPOST(query, undefined, { current }).then(result => {
            if (active) setLoaded({ scope, query, rows: result, revision });
        });
        return () => { active = false; };
    }, [query, scope, enabled, loaded, revision]);
    return { rows, invalidate };
}
