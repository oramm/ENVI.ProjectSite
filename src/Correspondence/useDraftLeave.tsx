import React, { useRef, useState } from "react";
import { Alert } from "../View/ui";
import { psButtonClass } from "../View/psAppearance";
import type { LeaveDraft } from "./DispatchEditor";

type Blocked = { next: () => unknown; stay?: () => void; kept?: boolean };

/** Przejście z otwartego szkicu: najpierw zapis, a gdy się nie uda, pytanie w `notice` zamiast utraty tekstu. */
export function useDraftLeave() {
    const leave = useRef<LeaveDraft>();
    const turn = useRef(0);
    const [blocked, setBlocked] = useState<Blocked>();
    /** `stay`: co cofnąć, gdy osoba zostaje w szkicu. */
    async function leaveThen(next: () => unknown, retry = false, stay?: () => void) {
        const mine = ++turn.current;
        const saved = !leave.current || await leave.current.save(retry);
        if (mine !== turn.current) return;
        if (saved) { setBlocked(undefined); await next(); }
        else setBlocked({ next, stay, kept: leave.current?.kept });
    }
    const notice = blocked && <Alert variant="danger" className="feed-blocked">
        <p>{blocked.kept ? "Twoich zmian nie ma w zapisanym szkicu. Są niżej, pod „Niezapisane zmiany do skopiowania”. Skopiuj je, zanim przejdziesz dalej."
            : "Nie udało się zapisać zmian. Tekst jest nadal w tym oknie, nie przechodzę do innego wiersza."}</p>
        <div className="feed-line">
            {!blocked.kept && <button type="button" className={psButtonClass("primary")} onClick={() => void leaveThen(blocked.next, true, blocked.stay)}>Ponów zapis</button>}
            <button type="button" className="feed-button" onClick={() => { setBlocked(undefined); blocked.stay?.(); }}>Zostań w szkicu</button>
            <button type="button" className={psButtonClass("outline-danger")} onClick={() => {
                turn.current++;
                leave.current?.discard();
                leave.current = undefined;
                setBlocked(undefined);
                void blocked.next();
            }}>Odrzuć zmiany</button>
        </div>
    </Alert>;
    return { leave, turn, leaveThen, setBlocked, notice };
}
