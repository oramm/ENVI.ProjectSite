import { useCallback, useLayoutEffect, useRef } from "react";

/** Wywołanie rozpoczyna nowy odczyt. Poprzedni traci prawo do publikacji także po odmontowaniu. */
export function useLatestRequest() {
    const sequence = useRef(0);
    const mounted = useRef(false);
    useLayoutEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            ++sequence.current;
        };
    }, []);
    return useCallback(() => {
        const request = ++sequence.current;
        return () => mounted.current && sequence.current === request;
    }, []);
}
