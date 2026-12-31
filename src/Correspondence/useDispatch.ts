import { UNSAFE_NavigationContext } from "react-router-dom";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Dispatch, dispatchApi, dispatchError, DraftChanges, Resolution, TextChanges } from "./dispatchApi";

// Bufor żyje tylko w pamięci bieżącego routera, także po Wstecz i zmianie trasy.
const buffers = new WeakMap<object, Map<number, TextChanges[]>>();

export function useDispatch(initial: Dispatch) {
    const [draft, setDraft] = useState(initial);
    const { navigator } = useContext(UNSAFE_NavigationContext);
    const [buffersById] = useState(() => buffers.get(navigator) ?? new Map<number, TextChanges[]>());
    const [filesRevision, refreshFiles] = useState(0);
    const [detached, setDetached] = useState<string[]>([]);
    const [{ changes, recovery }, setText] = useState<{ changes: TextChanges; recovery?: TextChanges[] }>({ changes: {}, recovery: buffersById.get(initial.id) });
    useLayoutEffect(() => {
        buffers.set(navigator, buffersById);
        if (Object.keys(changes).length) buffersById.set(initial.id, [...(recovery ?? []), changes]);
        else if (recovery) buffersById.set(initial.id, recovery);
        else buffersById.delete(initial.id);
    }, [navigator, buffersById, initial.id, changes, recovery]);
    function preserveChanges() {
        setText(state => Object.keys(state.changes).length ? { changes: {}, recovery: [...(state.recovery ?? []), state.changes] } : state);
    }
    function setChanges(update: (current: TextChanges) => TextChanges) {
        setText(state => ({ ...state, changes: update(state.changes) }));
    }
    const [busy, setBusy] = useState<"save" | "action" | null>(null);
    const [savedAt, setSavedAt] = useState("");
    const [error, setError] = useState("");
    const [conflict, setConflict] = useState(false);
    const [pollError, setPollError] = useState("");
    /** Osoba jest w połowie adresu: zapis dopiero po jego dokończeniu albo wyjściu z pola. */
    const [held, hold] = useState(false);
    const dirty = Object.keys(changes).length > 0;
    const locked = !!busy || dirty || conflict;
    const editable = draft.state === "DRAFT";

    useEffect(() => {
        if (!dirty && !recovery) return;
        function warn(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = ""; }
        function guard(e: MouseEvent) {
            const link = e.target instanceof Element && e.target.closest("a[href]");
            if (!link || e.ctrlKey || e.metaKey || e.shiftKey || link.getAttribute("target") === "_blank") return;
            if (!window.confirm("Masz niezapisany tekst. Opuścić edytor? Kopię znajdziesz po powrocie do tej wiadomości w tej karcie.")) {
                e.preventDefault();
                e.stopPropagation();
            }
        }
        document.addEventListener("click", guard, true);
        window.addEventListener("beforeunload", warn);
        return () => {
            document.removeEventListener("click", guard, true);
            window.removeEventListener("beforeunload", warn);
        };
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
            setConflict(false);
            if (saving) setSavedAt(new Date().toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" }));
        } catch (e) {
            const status = (e as { status?: number }).status;
            setConflict(status === 409 || status === 404 || !status || status >= 500);
            setError(dispatchError(e));
            if (status === 409) {
                if (saving) preserveChanges();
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

    async function saveDraft(delta: DraftChanges) {
        const updated = await dispatchApi.save(draft, delta);
        if (updated.id !== draft.id || updated.version !== draft.version + 1 || updated.state !== "DRAFT")
            throw Object.assign(new Error("Szkic zmienił się. Sprawdź aktualną wersję."), { status: 409 });
        // Bez wyboru plików nowy może być tylko PDF, który serwer dołączył po podpisie: to wymiana, nie strata.
        const swapped = !delta.selection && updated.attachments.some(p => p.kind === "DRIVE" && !draft.attachments.some(pin => pin.kind === "DRIVE" && pin.gdFileId === p.gdFileId));
        if (swapped) refreshFiles(n => n + 1);
        setDetached(swapped ? [] : draft.attachments.flatMap(pin =>
            pin.kind === "DRIVE" && (!delta.selection || delta.selection.some(item => item.key === "DRIVE:" + pin.gdFileId)) &&
            !updated.attachments.some(p => p.kind === "DRIVE" && p.gdFileId === pin.gdFileId) ? [pin.name] : []));
        return updated;
    }

    // Jeden PUT naraz. Zmiany wpisane w czasie zapisu czekają na wersję z jego odpowiedzi.
    function saveText() {
        return run(async () => {
            const updated = await saveDraft(changes);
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
        if (!editable || !dirty || busy || error || held) return;
        const timer = setTimeout(saveText, 1000);
        return () => clearTimeout(timer);
    }, [changes, draft, busy, error, held]);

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

    const canSend = editable && !locked && !draft.attachments.some(p => p.kind === "DRIVE" && p.unavailable) && draft.to.length > 0 && !!draft.subject.trim() && !draft.needsReplyChoice &&
        (!draft.pdfOlderToken || draft.pdfOlderToken === draft.pdfOlderAck) &&
        (!draft.letterId || draft.attachments.some(p => p.kind === "DRIVE" && (!p.source || p.source === "LETTER")));
    const latest = useRef({ busy, dirty, recovery, conflict, editable, saveText });
    const mounted = useRef(false);
    useLayoutEffect(() => { latest.current = { busy, dirty, recovery, conflict, editable, saveText }; });
    useLayoutEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    /** Zapisuje tekst przed opuszczeniem szkicu. `false` = zostajemy, bo zmian nie udało się zapisać.
     * `retry`: osoba prosi o ponowienie po błędzie; numer wersji nie pozwoli nadpisać cudzej zmiany. */
    async function flush(retry = false) {
        for (let tried = false; mounted.current;) {
            const now = latest.current;
            if (now.busy) await new Promise(resolve => setTimeout(resolve, 50));
            else if (!now.dirty) return !now.recovery;
            else if (tried || now.conflict && !retry || !now.editable) return false;
            else {
                tried = true;
                await now.saveText();
                // Stan po zapisie jest widoczny dopiero po następnym renderze.
                await new Promise(resolve => setTimeout(resolve));
            }
        }
        return true;
    }
    return {
        flush, hold, filesRevision, detached,
        /** Po konflikcie tekst jest już tylko w kopii do ręcznego przeniesienia, ponowienie zapisu nic nie da. */
        kept: !!recovery && !dirty,
        // Bufor czyścimy wprost: przy zamykaniu panelu efekt już się nie wykona.
        discard: () => { buffersById.delete(initial.id); setText({ changes: {} }); },
        draft, changes, recovery, dirty, editable, edit, busy, locked, savedAt, error, conflict, canSend,
        refreshState: () => !busy && (!dirty || conflict) && run(async () => {
            if (dirty) preserveChanges();
            const current = await dispatchApi.get(draft.id);
            refreshFiles(n => n + 1);
            return current;
        }),
        pollError, resume: () => setPollError(""),
        save: (delta: DraftChanges) => !locked && editable && run(() => saveDraft(delta), true),
        send: () => canSend && run(async () => ({ ...draft, ...await dispatchApi.send(draft), lastError: null })),
        resolve: (choice: Resolution) => !locked && run(() => dispatchApi.resolve(draft, choice)),
        copy: () => !locked && run(async () => ({ ...draft, ...await dispatchApi.copy(draft.id), copyError: null })),
    };
}
