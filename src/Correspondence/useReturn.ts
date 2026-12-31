import { useEffect, useRef } from "react";

/** Powrót do PS z innej karty albo programu. Kliknięcie w podgląd PDF w ramce to nie wyjście. */
export function useReturn(onReturn: () => void) {
    const latest = useRef(onReturn);
    latest.current = onReturn;
    useEffect(() => {
        let away = false;
        const leave = () => { away = document.activeElement?.tagName !== "IFRAME"; };
        const back = () => {
            if (document.visibilityState === "hidden") away = true;
            else if (away) { away = false; latest.current(); }
        };
        window.addEventListener("blur", leave);
        window.addEventListener("focus", back);
        document.addEventListener("visibilitychange", back);
        return () => {
            window.removeEventListener("blur", leave);
            window.removeEventListener("focus", back);
            document.removeEventListener("visibilitychange", back);
        };
    }, []);
}
