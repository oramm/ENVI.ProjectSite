import { useCallback, useLayoutEffect, useRef } from "react";

/** Wywołanie rozpoczyna nowy odczyt. Poprzedni traci prawo do publikacji także po odmontowaniu. */
export function useLatestRequest() {
    const sequence = useRef(0);
    useLayoutEffect(() => () => { ++sequence.current; }, []);
    return useCallback(() => {
        const request = ++sequence.current;
        return () => sequence.current === request;
    }, []);
}
