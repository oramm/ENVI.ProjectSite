import React, { useEffect, useRef, useState } from "react";
import { IncomingLetterContract, OurLetterContract } from "../../Typings/bussinesTypes";
import { psButtonClass } from "../View/psAppearance";
import { fetchLetter, LetterRow } from "./feed";
import { FeedDrawer } from "./FeedDrawer";
import { fetchSyncStatus, MailboxSyncStatus } from "./correspondenceApi";

export function LetterMail({ letter }: { letter: IncomingLetterContract | OurLetterContract }) {
    const [item, setItem] = useState<LetterRow>();
    const [boxes, setBoxes] = useState<MailboxSyncStatus[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const request = useRef<AbortController>();
    useEffect(() => () => request.current?.abort(), [letter.id]);

    async function open() {
        setBusy(true);
        setError("");
        try {
            const controller = new AbortController();
            request.current?.abort();
            request.current = controller;
            const match = await fetchLetter(letter.id, controller.signal);
            if (controller.signal.aborted) return;
            setItem(match);
            const result = await fetchSyncStatus();
            if (!controller.signal.aborted) setBoxes(result.mailboxes);
        } catch { setError("Nie udało się odczytać poczty pisma."); }
        finally { setBusy(false); }
    }
    return <>
        <button type="button" className={psButtonClass("outline-primary")} aria-disabled={busy}
            onClick={() => { if (!busy) void open(); }}>{busy ? "Ładuję…" : "Poczta pisma"}</button>
        {error && <span role="alert">{error}</span>}
        {item && <FeedDrawer row={item} boxes={boxes} close={() => setItem(undefined)} onChanged={() => setItem(current => current === item ? undefined : current)} />}
    </>;
}
