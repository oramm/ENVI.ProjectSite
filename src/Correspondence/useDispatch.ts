import { useEffect, useState } from "react";
import { Dispatch, dispatchApi, dispatchError, DraftChanges, Resolution, TextChanges } from "./dispatchApi";

export function useDispatch(initial: Dispatch) {
    const [draft, setDraft] = useState(initial);
    const [{ changes, recovery }, setText] = useState<{ changes: TextChanges; recovery?: TextChanges[] }>({ changes: {} });
    function preserveChanges() {
        setText(state => ({ changes: {}, recovery: [...(state.recovery ?? []), state.changes] }));
    }
    function setChanges(update: (current: TextChanges) => TextChanges) {
        setText(state => ({ ...state, changes: update(state.changes) }));
    }
    const [busy, setBusy] = useState<"save" | "action" | null>(null);
    const [savedAt, setSavedAt] = useState("");
    const [error, setError] = useState("");
    const [conflict, setConflict] = useState(false);
    const [pollError, setPollError] = useState("");
    const dirty = Object.keys(changes).length > 0;
    const locked = !!busy || dirty || conflict;
    const editable = draft.state === "DRAFT";

    useEffect(() => {
        if (!dirty && !recovery) return;
        function warn(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = ""; }
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty, recovery]);

    function edit(delta: TextChanges) {
        setChanges(current => ({ ...current, ...delta }));
        if (!conflict) setError("");
    }

    async function run(action: () => Promise<Dispatch>, saving = false) {
        setBusy(saving ? "save" : "action");
        setError("");
        setPollError("");
        try {
            const result = await action();
            setDraft(result);
            if (saving) setSavedAt(new Date().toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" }));
        } catch (e) {
            const status = (e as { status?: number }).status;
            setConflict(status === 409 || status === 404 || !status || status >= 500);
            setError(dispatchError(e));
            if (status === 409) {
                if (saving && dirty) preserveChanges();
                try {
                    const current = await dispatchApi.get(draft.id);
                    setDraft(current);
                    if (current.state !== "DRAFT") {
                        setConflict(false);
                        setError("Stan wysyłki zmienił się. Poniżej widzisz aktualną wiadomość.");
                    }
                } catch (readError) {
                    const reason = dispatchError(e);
                    const readReason = dispatchError(readError);
                    setError(reason === readReason ? reason : reason + " " + readReason);
                }
            }
        } finally { setBusy(null); }
    }

    // Jeden PUT naraz. Zmiany wpisane w czasie zapisu czekają na wersję z jego odpowiedzi.
    function saveText() {
        return run(async () => {
            const updated = await dispatchApi.save(draft, changes);
            setChanges(current => {
                const remaining = { ...current };
                for (const key of Object.keys(changes) as (keyof TextChanges)[]) {
                    if (remaining[key] === changes[key]) delete remaining[key];
                }
                return remaining;
            });
            return updated;
        }, true);
    }
    useEffect(() => {
        if (!editable || !dirty || busy || error) return;
        const timer = setTimeout(saveText, 1000);
        return () => clearTimeout(timer);
    }, [changes, draft, busy, error]);

    // Następny odczyt dopiero po poprzednim. Rozstrzygnięcie unieważnia starszy odczyt.
    useEffect(() => {
        if (busy || conflict || pollError || (draft.state !== "SENDING" && draft.copyState !== "PENDING")) return;
        let cancelled = false;
        const timer = setTimeout(async () => {
            try {
                const next = await dispatchApi.get(draft.id);
                if (!cancelled) setDraft(next);
            } catch (e) {
                if (!cancelled) setPollError(dispatchError(e));
            }
        }, 2000);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [draft, busy, conflict, pollError]);

    const canSend = editable && !locked && draft.to.length > 0 && !!draft.subject.trim() && !draft.needsReplyChoice &&
        (!draft.pdfOlderToken || draft.pdfOlderToken === draft.pdfOlderAck) &&
        (!draft.letterId || draft.attachments.some(p => p.kind === "DRIVE" && (!p.source || p.source === "LETTER")));
    return {
        draft, changes, recovery, dirty, editable, edit, busy, locked, savedAt, error, conflict, canSend,
        refreshState: () => !busy && (!dirty || conflict) && run(async () => {
            if (dirty) preserveChanges();
            const current = await dispatchApi.get(draft.id);
            setConflict(false);
            return current;
        }),
        pollError, resume: () => setPollError(""),
        save: (delta: DraftChanges) => !locked && editable && run(() => dispatchApi.save(draft, delta), true),
        send: () => canSend && run(async () => ({ ...draft, ...await dispatchApi.send(draft), lastError: null })),
        resolve: (choice: Resolution) => !locked && run(() => dispatchApi.resolve(draft, choice)),
        copy: () => !locked && run(async () => ({ ...draft, ...await dispatchApi.copy(draft.id), copyError: null })),
    };
}
