import React, { useEffect, useRef, useState } from "react";
import { IncomingLetterContract, OurLetterContract } from "../../Typings/bussinesTypes";
import { psButtonClass } from "../View/psAppearance";
import { Cursor, fetchFeed, LetterRow } from "./feed";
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
            const searchText = String(letter.number ?? "").slice(0, 200) || undefined;
            let cursor: Cursor | undefined;
            do {
                const page = await fetchFeed({ filter: "LETTERS", searchText, cursor }, controller.signal);
                if (controller.signal.aborted) return;
                const match = page.rows.find(row => row.kind === "letter" && row.id === letter.id);
                if (match?.kind === "letter") {
                    setItem(match);
                    void fetchSyncStatus().then(result => {
                        if (!controller.signal.aborted) setBoxes(result.mailboxes);
                    }).catch(() => setError("Nie udało się odczytać stanu skrzynek."));
                    return;
                }
                cursor = page.nextCursor ?? undefined;
            } while (cursor);
            setError("Pismo jest niedostępne. Odśwież rejestr.");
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
