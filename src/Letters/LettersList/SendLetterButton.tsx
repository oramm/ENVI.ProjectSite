import React, { useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleCheck, faEnvelope, faPaperPlane, faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import { Toast } from "react-bootstrap";
import { useNavigate } from "react-router-dom";
import { IncomingLetterContract, OurLetterContract } from "../../../Typings/bussinesTypes";
import { fetchSyncStatus } from "../../Correspondence/correspondenceApi";
import { dispatchApi, dispatchError, dispatchPath, DispatchSummary, stateLabel } from "../../Correspondence/dispatchApi";
import MainSetup from "../../React/MainSetupReact";
import { RowActionMenuItemProps } from "../../View/Resultsets/FilterableTable/FilterableTableTypes";

type Props = RowActionMenuItemProps<OurLetterContract | IncomingLetterContract>;

export function SendLetterButton({ dataObject, layout }: Props) {
    if (!dataObject.isOur || MainSetup.isRoleAllowed(MainSetup.NO_PROJECT_MAIL_ROLES)) return null;
    return <LetterAction key={dataObject.id} letter={dataObject} layout={layout} />;
}

function LetterAction({ letter, layout }: { letter: OurLetterContract; layout: Props["layout"] }) {
    const [existing, setExisting] = useState<DispatchSummary>();
    const [busy, setBusy] = useState(true);
    const [blocked, setBlocked] = useState("");
    const [error, setError] = useState("");
    const navigate = useNavigate();
    const projectOurId = letter._project?.ourId;
    const unavailable = "Brak dostępnej skrzynki do wysyłki tego pisma w pilotażu.";

    useEffect(() => {
        let cancelled = false;
        async function check() {
            const [dispatch] = await dispatchApi.list(letter.id);
            if (cancelled) return;
            if (dispatch) { setExisting(dispatch); return; }
            if (!projectOurId) { setBlocked("Nie udało się ustalić projektu pisma."); return; }
            // Stan synchronizacji potwierdza tylko dostęp do skrzynki. Pilotaż sprawdza serwer przy tworzeniu szkicu.
            const status = await fetchSyncStatus({ projectOurId });
            if (!cancelled && !status.mailboxes.length) setBlocked(unavailable);
        }
        check().catch(() => { if (!cancelled) setBlocked("Nie udało się sprawdzić dostępności wysyłki."); })
            .finally(() => { if (!cancelled) setBusy(false); });
        return () => { cancelled = true; };
    }, [letter.id, projectOurId]);

    async function open() {
        if (existing) { navigate(dispatchPath(existing.id)); return; }
        setBusy(true);
        try {
            const draft = await dispatchApi.create({ letterId: letter.id });
            navigate(dispatchPath(draft.id));
        } catch (e) {
            if ((e as { status?: number }).status === 404) {
                setBlocked(unavailable);
                setError(unavailable);
            } else setError(dispatchError(e));
        } finally { setBusy(false); }
    }

    const label = existing ? `Wysyłka: ${stateLabel[existing.state]}` : "Wyślij pismo";
    const icon = existing?.state === "SENT" ? faCircleCheck : existing?.state === "TO_CLARIFY" ? faTriangleExclamation
        : existing?.state === "DRAFT" ? faEnvelope : faPaperPlane;
    return <span title={blocked || label} onClick={e => e.stopPropagation()}>
        <button type="button" className={`border-0 p-0 bg-transparent icon icon-${layout} ${blocked || busy ? "text-muted" : "text-primary"}`}
            aria-label={label} disabled={busy || !!blocked} onClick={open}>
            <FontAwesomeIcon icon={icon} size="lg" />
        </button>
        <Toast show={!!error} onClose={() => setError("")} autohide delay={6000}
            className="position-fixed bottom-0 end-0 m-2" style={{ zIndex: 1080, maxWidth: "calc(100vw - 1rem)" }}>
            <Toast.Body>{error}</Toast.Body>
        </Toast>
    </span>;
}
