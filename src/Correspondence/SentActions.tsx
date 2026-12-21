import React, { useEffect, useRef, useState } from "react";
import { psButtonClass } from "../View/psAppearance";
import { fetchSyncStatus } from "./correspondenceApi";
import { Dispatch, dispatchApi, dispatchError, dispatchPath, ReplyKind } from "./dispatchApi";
import { useMailAccess } from "./MailAccess";

export function SentActions({ item, allowed }: { item: Dispatch; allowed?: boolean }) {
    const [canSend, setCanSend] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const { refresh } = useMailAccess();
    const active = useRef(false);
    const { incomingMailId, mailboxId, state } = item;
    useEffect(() => {
        active.current = true;
        let current = true;
        if (state === "SENT" && incomingMailId && allowed === undefined) {
            fetchSyncStatus().then(({ mailboxes }) => {
                if (current) setCanSend(mailboxes.some(box => box.id === mailboxId && box.canDispatch));
            }).catch(() => { if (current) setError("Nie udało się sprawdzić dostępu do skrzynki."); });
        }
        return () => { current = false; active.current = false; };
    }, [incomingMailId, mailboxId, state, allowed]);

    async function start(kind: ReplyKind) {
        if (!incomingMailId || busy) return;
        const origin = window.location.hash;
        setBusy(true);
        setError("");
        try {
            const result = await dispatchApi.create({ sourceMailId: incomingMailId, mailboxId, kind,
                expectedDirection: kind === "FORWARD" ? undefined : "OUT" });
            if (active.current && origin === window.location.hash) window.location.hash = dispatchPath(result.id);
            else refresh();
        } catch (e) { setError(dispatchError(e)); }
        finally { setBusy(false); }
    }

    if (state !== "SENT" || !incomingMailId) return null;
    return <div className="tw-flex tw-flex-wrap tw-gap-ps-8">
        {(allowed ?? canSend) && <>
            <button type="button" className={psButtonClass("primary")} disabled={busy} onClick={() => start("REPLY")}>Odpowiedz</button>
            <button type="button" className={psButtonClass("outline-primary")} disabled={busy} onClick={() => start("REPLY_ALL")}>Odpowiedz wszystkim</button>
            <button type="button" className={psButtonClass("outline-primary")} disabled={busy} onClick={() => start("FORWARD")}>Przekaż</button>
        </>}
        {error && <span role="alert">{error}</span>}
    </div>;
}
