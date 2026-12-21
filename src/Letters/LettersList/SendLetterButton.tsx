import React, { useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleCheck, faEnvelope, faPaperPlane, faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import { Toast } from "react-bootstrap";
import { useNavigate } from "react-router-dom";
import { IncomingLetterContract, OurLetterContract } from "../../../Typings/bussinesTypes";
import { DeliveryState } from "../../Correspondence/DeliveryBadges";
import { fetchSyncStatus } from "../../Correspondence/correspondenceApi";
import { dispatchApi, dispatchError, dispatchPath, DispatchSummary, stateLabel } from "../../Correspondence/dispatchApi";
import MainSetup from "../../React/MainSetupReact";
import { RowActionMenuItemProps } from "../../View/Resultsets/FilterableTable/FilterableTableTypes";
import { PsAppearance, psIconButton } from "../../View/psAppearance";

type Props = RowActionMenuItemProps<OurLetterContract | IncomingLetterContract> & { appearance?: PsAppearance };

const DispatchProjects = React.createContext<() => Promise<Set<string>>>(async () => new Set());

export function SendLetterProvider({ children }: { children: React.ReactNode }) {
    const request = React.useRef<Promise<Set<string>>>();
    const projects = React.useCallback(() => request.current ??= fetchSyncStatus()
        .then(({ mailboxes }) => new Set(mailboxes.flatMap(box => box.canDispatch && box.projectOurId ? [box.projectOurId] : [])))
        .catch(error => { request.current = undefined; throw error; }), []);
    return <DispatchProjects.Provider value={projects}>{children}</DispatchProjects.Provider>;
}

export function SendLetterButton({ dataObject, layout, appearance = "legacy" }: Props) {
    if (!dataObject.isOur || MainSetup.isRoleAllowed(MainSetup.NO_PROJECT_MAIL_ROLES)) return null;
    return <LetterAction key={dataObject.id} letter={dataObject} layout={layout} appearance={appearance} />;
}

function LetterAction({ letter, layout, appearance }: { letter: OurLetterContract; layout: Props["layout"]; appearance: PsAppearance }) {
    const projects = React.useContext(DispatchProjects);
    const [available, setAvailable] = useState(false);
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
            if (!projectOurId || !(await projects()).has(projectOurId) || cancelled) return;
            setAvailable(true);
            // Tylko aktywny wiersz. Lista ogólna pomija wysłane pisma z potwierdzoną kopią.
            const [dispatch] = await dispatchApi.list(letter.id);
            if (!cancelled) setExisting(dispatch);
        }
        check().catch(() => { if (!cancelled) setBlocked("Nie udało się sprawdzić dostępności wysyłki."); })
            .finally(() => { if (!cancelled) setBusy(false); });
        return () => { cancelled = true; };
    }, [letter.id, projectOurId, projects]);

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

    if (!available && !blocked) return null;
    const label = existing ? `Wysyłka: ${stateLabel[existing.state]}` : "Wyślij pismo";
    const icon = existing?.state === "SENT" ? faCircleCheck : existing?.state === "TO_CLARIFY" ? faTriangleExclamation
        : existing?.state === "DRAFT" ? faEnvelope : faPaperPlane;
    return <span className={appearance === "ps" ? "tw-flex tw-flex-wrap tw-items-center tw-gap-ps-8" : undefined} title={blocked || label} onClick={e => e.stopPropagation()}>
        <button type="button" className={appearance === "ps" ? psIconButton : `border-0 p-0 bg-transparent icon icon-${layout} ${blocked || busy ? "text-muted" : "text-primary"}`}
            aria-label={label} aria-description={blocked || undefined} disabled={busy || !!blocked} onClick={open}>
            <FontAwesomeIcon icon={icon} size="lg" aria-hidden="true" />
        </button>
        {existing && appearance === "ps" && <>
            <DeliveryState state={existing.state} />
            {existing.sentAt && <time dateTime={existing.sentAt}>Wysyłka maila: {new Date(existing.sentAt).toLocaleString("pl-PL", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Warsaw" })}</time>}
        </>}
        <Toast show={!!error} onClose={() => setError("")} autohide delay={6000}
            className="position-fixed bottom-0 end-0 m-2" style={{ zIndex: 1080, maxWidth: "calc(100vw - 1rem)" }}>
            <Toast.Body>{error}</Toast.Body>
        </Toast>
    </span>;
}
