import React, { useEffect, useLayoutEffect, useState } from "react";

const NARROW = 960;
/** Poniżej tej szerokości panel zasłania listę zamiast stać obok. */
export function useNarrow() {
    const [narrow, setNarrow] = useState(window.innerWidth < NARROW);
    useEffect(() => {
        const update = () => setNarrow(window.innerWidth < NARROW);
        window.addEventListener("resize", update);
        return () => window.removeEventListener("resize", update);
    }, []);
    return narrow;
}

/** Wysokość menu i stopki dla `--feed-top`: ekran `.feed-split` wypełnia dokładnie miejsce między nimi. */
export function useSplitTop(split: React.RefObject<HTMLElement>) {
    const [top, setTop] = useState(72);
    useLayoutEffect(() => {
        const measure = () => {
            const footer = document.getElementById("app-footer")?.offsetHeight ?? 0;
            if (split.current) setTop(Math.round(split.current.getBoundingClientRect().top + window.scrollY + footer));
        };
        measure();
        window.addEventListener("resize", measure);
        return () => window.removeEventListener("resize", measure);
    }, []);
    return top;
}
