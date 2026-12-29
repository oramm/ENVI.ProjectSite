import {
    faArrowUpRightFromSquare,
    faCircleCheck,
    faDownload,
    faFileLines,
    faFilePdf,
    faTriangleExclamation,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Form, Modal, Spinner } from "../View/ui";
import {
    CreatedSigningJob,
    FINISHED_JOB_STATUSES,
    GraphicPlacement,
    GraphicPlaceSearch,
    LetterSignature,
    ManualUploadResult,
    SignableFile,
    SigningApi,
    SigningJobState,
} from "./SigningApi";
import { SigningSource } from "./SigningSource";
import { GraphicPlacePicker } from "./GraphicPlacePicker";
import {
    CANCEL_REASON_FROM_PS,
    explainCancelReason,
    formatCheckCode,
    pluralFiles,
    pluralPages,
    pluralPlaces,
    pluralSignedFiles,
} from "./signingTexts";
import { UploadSignedPanel } from "./UploadSignedPanel";

/** Po tylu sekundach bez reakcji programu zakładamy, że programu nie ma na tym komputerze. */
export const PROGRAM_MISSING_AFTER_MS = 20_000;
/** Jak często pytamy serwer o stan zlecenia. */
const POLL_MS = 1500;

type Phase = "loading" | "loadError" | "select" | "picker" | "starting" | "job" | "upload";
type Selection = Record<string, { sign: boolean; graphic: boolean }>;
type GraphicPlaceState =
    | { status: "searching" }
    | { status: "error"; message: string }
    | { status: "unavailable" }
    | { status: "ready"; search: GraphicPlaceSearch; placement?: GraphicPlacement; label?: string };

const fileKey = (file: Pick<SignableFile, "kind" | "gdFileId">) =>
    file.kind === "LETTER_DOC" ? "LETTER_DOC" : `F:${file.gdFileId}`;

function describeFormat(file: SignableFile): string {
    if (file.mimeType === "application/pdf") return "PDF";
    if (file.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "Word (DOCX) — zamienię go na PDF";
    if (file.mimeType === "application/vnd.google-apps.document") return "Dokument Google — zamienię go na PDF";
    if (file.mimeType === "application/vnd.google-apps.spreadsheet") return "Arkusz Google — zamienię go na PDF";
    return file.mimeType;
}

/** Otwiera program przez własny protokół, nie opuszczając strony (kliknięcie niewidocznego linku). */
function launchProtocol(href: string) {
    const link = document.createElement("a");
    link.href = href;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

function formatClock(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
}

const STEPS = ["Wybór plików", "Program ENVI Podpis", "Kontrola i PIN", "Zapis na Dysku"];

function Stepper({ current }: { current: number }) {
    return (
        <ol
            className="tw-list-none tw-pl-0 tw-flex tw-flex-wrap tw-mb-4 tw-p-0"
            style={{ gap: "6px 18px", fontSize: ".85rem" }}
            aria-label="Postęp podpisywania"
        >
            {STEPS.map((label, index) => {
                const done = index < current;
                const active = index === current;
                return (
                    <li
                        key={label}
                        aria-current={active ? "step" : undefined}
                        className={active ? "tw-font-ps-bold tw-text-ps-success-fg" : done ? "tw-text-ps-success-fg" : "tw-text-ps-text-secondary"}
                    >
                        <span
                            className="tw-inline-flex tw-items-center tw-justify-center tw-mr-1"
                            style={{
                                width: "20px",
                                height: "20px",
                                borderRadius: "50%",
                                fontSize: ".72rem",
                                border: "1px solid currentColor",
                                backgroundColor: done || active ? "currentColor" : "transparent",
                            }}
                        >
                            <span style={{ color: done || active ? "#fff" : "inherit" }}>{done ? "✓" : index + 1}</span>
                        </span>
                        {label}
                    </li>
                );
            })}
        </ol>
    );
}

function Waiting({ title, children }: { title: string; children?: React.ReactNode }) {
    return (
        <Alert variant="info" className="tw-flex tw-items-start" style={{ gap: "12px" }} role="status">
            <Spinner animation="border" size="sm" role="status" aria-hidden="true" className="tw-mt-1" />
            <div>
                <strong>{title}</strong>
                {children && <div className="tw-mt-1">{children}</div>}
            </div>
        </Alert>
    );
}

type ContentProps = {
    /** Co podpisujemy (pismo, oferta…): skąd pliki, dokąd podpisane kopie, jakimi słowami o tym mówić. */
    source: SigningSource;
    onHide: () => void;
    /** Wywoływane raz, gdy zlecenie zakończyło się podpisem (odświeżenie listy, komunikat). */
    onSigned?: (signedFiles: number) => void;
    /** Wywoływane po przyjęciu pliku wgranego ręcznie („Wgraj podpisany” w tym oknie). */
    onUploaded?: (result: ManualUploadResult) => void;
    /** Otwórz od razu widok „Wgraj podpisany”. */
    startInUpload?: boolean;
};

/**
 * Okno „PDF z podpisem”: wybór plików → program ENVI Podpis → kontrola i PIN → zapis na Dysku.
 * W każdym stanie okno mówi, co się właśnie dzieje i co użytkownik ma teraz zrobić.
 */
function SignDocumentsModalContent({ source, onHide, onSigned, onUploaded, startInUpload }: ContentProps) {
    const [phase, setPhase] = useState<Phase>(startInUpload ? "upload" : "loading");
    const [signable, setSignable] = useState<Awaited<ReturnType<SigningSource["listFiles"]>> | null>(null);
    const [selection, setSelection] = useState<Selection>({});
    const [places, setPlaces] = useState<Record<string, GraphicPlaceState>>({});
    const [pickerFile, setPickerFile] = useState<SignableFile | null>(null);
    const placeRequests = useRef<Record<string, symbol>>({});
    const [loadError, setLoadError] = useState<string | null>(null);
    const [startError, setStartError] = useState<string | null>(null);
    const [existing, setExisting] = useState<LetterSignature[]>([]);

    const [job, setJob] = useState<CreatedSigningJob | null>(null);
    const [state, setState] = useState<SigningJobState | null>(null);
    const [launchedAt, setLaunchedAt] = useState<number>(0);
    const [now, setNow] = useState<number>(Date.now());
    const [pollProblem, setPollProblem] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [cancelling, setCancelling] = useState(false);
    const reportedDone = useRef(false);
    const mounted = useRef(true);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            placeRequests.current = {};
        };
    }, []);

    // ------------------------------------------------------------------ 1. lista plików

    const loadFiles = useCallback(async () => {
        placeRequests.current = {};
        setPlaces({});
        setPickerFile(null);
        setPhase("loading");
        setLoadError(null);
        try {
            const result = await source.listFiles();
            if (!mounted.current) return;
            setSignable(result);
            const initial: Selection = {};
            for (const file of result.files) initial[fileKey(file)] = { sign: source.preselectFiles !== false && !file.folderId && !file.signedNameHint, graphic: source.graphicPlace ? false : file.withGraphic };
            setSelection(initial);
            setPhase("select");
        } catch (error) {
            if (!mounted.current) return;
            setLoadError(error instanceof Error ? error.message : "Nie udało się wczytać listy plików.");
            setPhase("loadError");
        }
        // Ostrzeżenie o już istniejących podpisach jest dodatkiem: jego błąd nie blokuje podpisywania.
        try {
            const signatures = await source.listSignatures();
            if (mounted.current) setExisting(signatures);
        } catch {
            if (mounted.current) setExisting([]);
        }
    }, [source]);

    useEffect(() => {
        if (!startInUpload) loadFiles();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    function clearPlace(file: SignableFile) {
        const key = fileKey(file);
        delete placeRequests.current[key];
        setPlaces((prev) => {
            const next = { ...prev };
            delete next[key];
            return next;
        });
    }

    async function locatePlace(file: SignableFile) {
        if (!source.graphicPlace) return;
        const key = fileKey(file);
        const request = Symbol();
        placeRequests.current[key] = request;
        setPlaces((prev) => ({ ...prev, [key]: { status: "searching" } }));
        try {
            const search = await source.graphicPlace.locate(file);
            if (!mounted.current || placeRequests.current[key] !== request) return;
            if (!search.pages.some((page) => page.placeable)) {
                setSelection((prev) => ({ ...prev, [key]: { ...prev[key], graphic: false } }));
                setPlaces((prev) => ({ ...prev, [key]: { status: "unavailable" } }));
                return;
            }
            const candidate = search.candidates.length === 1 ? search.candidates[0] : undefined;
            setPlaces((prev) => ({ ...prev, [key]: {
                status: "ready", search,
                placement: candidate ? { page: candidate.page, rect: candidate.rect } : undefined,
                label: candidate?.label,
            } }));
        } catch (error) {
            if (!mounted.current || placeRequests.current[key] !== request) return;
            setPlaces((prev) => ({ ...prev, [key]: {
                status: "error", message: error instanceof Error ? error.message : "Sprawdź połączenie z PS i spróbuj ponownie.",
            } }));
        }
    }

    const loadPickerPage = useCallback((page: number) => source.graphicPlace!.pageImage(pickerFile!, page), [source, pickerFile]);

    // ------------------------------------------------------------------ 2. zakładanie zlecenia

    const selectedFiles = (signable?.files ?? []).filter((file) => selection[fileKey(file)]?.sign);
    const maxFiles = signable?.maxFiles;
    const tooManyFiles = maxFiles !== undefined && selectedFiles.length > maxFiles;
    const missingPlaces = source.graphicPlace ? selectedFiles.filter((file) => {
        const key = fileKey(file);
        const place = places[key];
        return selection[key]?.graphic && (place?.status !== "ready" || !place.placement);
    }) : [];

    async function startJob() {
        if (!signable || selectedFiles.length === 0 || missingPlaces.length > 0 || tooManyFiles) return;
        setStartError(null);
        setActionError(null);
        setPhase("starting");
        // Poprzednie zlecenie (jeszcze aktywne) zamykamy, żeby nie wisiał ważny token.
        await cancelSilently();
        try {
            const created = await source.createJob(
                selectedFiles.map((file) => {
                    const key = fileKey(file);
                    const withGraphic = !source.graphicPlace && file.graphicLocked ? true : !!selection[key]?.graphic;
                    const place = places[key];
                    return {
                        kind: file.kind,
                        gdFileId: file.kind === "DRIVE_FILE" ? file.gdFileId : undefined,
                        withGraphic,
                        ...(source.graphicPlace && withGraphic && place?.status === "ready" ? { placement: place.placement } : {}),
                    };
                })
            );
            if (!mounted.current) return;
            reportedDone.current = false;
            setJob(created);
            setState(null);
            setPollProblem(false);
            setLaunchedAt(Date.now());
            setNow(Date.now());
            setPhase("job");
            launchProtocol(created.protocolUrl);
        } catch (error) {
            if (!mounted.current) return;
            setStartError(error instanceof Error ? error.message : "Nie udało się założyć zlecenia podpisu.");
            setPhase("select");
        }
    }

    async function cancelSilently() {
        if (job && (!state || !FINISHED_JOB_STATUSES.includes(state.status))) {
            try {
                await SigningApi.cancelJob(job.jobId, CANCEL_REASON_FROM_PS);
            } catch {
                // zlecenie i tak wygasa samo po kilku minutach
            }
        }
        setJob(null);
        setState(null);
    }

    // ------------------------------------------------------------------ 3-6. odpytywanie zlecenia

    const jobId = job?.jobId;
    useEffect(() => {
        if (jobId === undefined) return;
        let stopped = false;
        let timer: ReturnType<typeof setTimeout> | undefined;

        const tick = async () => {
            let finished = false;
            try {
                const next = await SigningApi.getJobState(jobId);
                if (stopped) return;
                setState(next);
                setPollProblem(false);
                finished = FINISHED_JOB_STATUSES.includes(next.status);
            } catch {
                if (stopped) return;
                // Chwilowy brak łączności nie kończy zlecenia: pokazujemy uwagę i pytamy dalej.
                setPollProblem(true);
            }
            if (!finished && !stopped) timer = setTimeout(tick, POLL_MS);
        };
        tick();

        return () => {
            stopped = true;
            if (timer) clearTimeout(timer);
        };
    }, [jobId]);

    // Zegar odświeżający odliczanie („nie widzę programu”, godzina wygaśnięcia).
    const jobActive = !!job && (!state || !FINISHED_JOB_STATUSES.includes(state.status));
    useEffect(() => {
        if (!jobActive) return;
        const interval = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(interval);
    }, [jobActive]);

    useEffect(() => {
        if (state?.status === "done" && !reportedDone.current) {
            reportedDone.current = true;
            source.onChanged();
            onSigned?.(state.files.filter((file) => !!file.signedGdFileId).length);
        }
    }, [state, source, onSigned]);

    async function cancelFromPs() {
        if (!job) return;
        setCancelling(true);
        setActionError(null);
        try {
            await SigningApi.cancelJob(job.jobId, CANCEL_REASON_FROM_PS);
            if (!mounted.current) return;
            setState({
                jobId: job.jobId,
                status: "cancelled",
                expiresAt: job.expiresAt,
                failureMessage: null,
                cancelReason: CANCEL_REASON_FROM_PS,
                signer: null,
                certChangedWarning: false,
                files: [],
            });
        } catch (error) {
            if (!mounted.current) return;
            setActionError(
                error instanceof Error
                    ? `${error.message} Poczekaj chwilę i sprawdź, co pokazuje to okno.`
                    : "Nie udało się anulować zlecenia."
            );
        } finally {
            if (mounted.current) setCancelling(false);
        }
    }

    /** „Wgraj podpisany” zamyka aktywne zlecenie, żeby nie podpisać dwa razy (programem i ręcznie). */
    async function openUpload() {
        await cancelSilently();
        setActionError(null);
        setPhase("upload");
    }

    function backToSelection() {
        setJob(null);
        setState(null);
        setActionError(null);
        setStartError(null);
        setPhase("select");
    }

    // ------------------------------------------------------------------ widoki

    const status = state?.status ?? (job ? "created" : undefined);
    const programMissing = status === "created" && now - launchedAt >= PROGRAM_MISSING_AFTER_MS;
    const locked = phase === "starting" || (phase === "job" && jobActive);
    const closable = !locked && status !== "finalizing";

    // Po zakończeniu bez podpisu (anulowane, wygasłe, nieudane) „postęp” nic już nie mówi — chowamy go.
    const jobStopped = phase === "job" && (status === "cancelled" || status === "expired" || status === "failed");
    const currentStep =
        phase !== "job"
            ? 0
            : status === "created" || status === "preparing"
              ? 1
              : status === "prepared"
                ? 2
                : 3;

    const texts = source.texts;
    const title = `PDF z podpisem — ${texts.subject}`;

    function renderPlace(file: SignableFile) {
        const place = places[fileKey(file)];
        if (!place) return null;
        if (place.status === "searching") return (
            <div className="tw-text-ps-sm tw-text-ps-text-secondary tw-mt-1" role="status">
                <Spinner animation="border" size="sm" aria-hidden="true" className="tw-mr-2" />
                Szukam w dokumencie miejsca na podpis…
            </div>
        );
        if (place.status === "unavailable") return (
            <Alert variant="warning" className="tw-text-ps-sm tw-py-2 tw-mt-2 tw-mb-0">
                W tym pliku nie da się ustawić grafiki (strony mają nietypowy układ, np. są obrócone). Podpisz go
                bez grafiki.
            </Alert>
        );
        if (place.status === "error") return (
            <Alert variant="warning" className="tw-text-ps-sm tw-py-2 tw-mt-2 tw-mb-0">
                Nie udało się sprawdzić dokumentu: {place.message}
                <div><Button variant="link" size="sm" className="tw-p-0" onClick={() => locatePlace(file)}>Spróbuj ponownie</Button></div>
            </Alert>
        );
        const chooseButton = (
            <Button variant="link" size="sm" className="tw-p-0" onClick={() => { setPickerFile(file); setPhase("picker"); }}>
                {place.placement ? "Pokaż lub zmień miejsce" : "Wskaż miejsce"}
            </Button>
        );
        if (place.placement) return (
            <div className="tw-text-ps-sm tw-text-ps-text-secondary tw-mt-1" style={{ overflowWrap: "anywhere" }}>
                <div>{place.label !== undefined
                    ? `Grafika stanie na stronie ${place.placement.page}, przy napisie „${place.label}”.`
                    : `Grafika stanie na stronie ${place.placement.page}, w miejscu wskazanym przez Ciebie.`}</div>
                {chooseButton}
            </div>
        );
        const count = pluralPlaces(place.search.candidates.length);
        return (
            <Alert variant="warning" className="tw-text-ps-sm tw-py-2 tw-mt-2 tw-mb-0">
                <div>{place.search.candidates.length === 0
                    ? "Nie znalazłem w dokumencie miejsca na podpis. Wskaż, gdzie ma stanąć grafika."
                    : `W dokumencie ${count.endsWith("miejsca") ? "są" : "jest"} ${count} na podpis. Wskaż właściwe.`}</div>
                {chooseButton}
            </Alert>
        );
    }

    function renderSelect() {
        if (!signable) return null;
        const letterFile = signable.files.find((file) => file.kind === "LETTER_DOC");
        const attachments = signable.files.filter((file) => file.kind !== "LETTER_DOC");
        const rows = letterFile ? [letterFile, ...attachments] : attachments;
        const folders = new Map<string | undefined, SignableFile[]>();
        for (const file of rows) {
            const group = folders.get(file.folderId) ?? [];
            group.push(file);
            folders.set(file.folderId, group);
        }
        const hasSubfolders = folders.size > 1 || attachments.some((file) => file.folderId);

        const canSelectAll = rows.some((file) => !selection[fileKey(file)]?.sign);

        function setSign(files: SignableFile[], sign: boolean) {
            const changed = files.filter((file) => Boolean(selection[fileKey(file)]?.sign) !== sign);
            if (changed.length === 0) return;
            setSelection((prev) => {
                const next = { ...prev };
                for (const file of changed) next[fileKey(file)] = { ...prev[fileKey(file)], sign };
                return next;
            });
            for (const file of changed) {
                if (!sign) clearPlace(file);
                else if (selection[fileKey(file)]?.graphic) locatePlace(file);
            }
        }
        function setGraphic(file: SignableFile, graphic: boolean) {
            setSelection((prev) => ({ ...prev, [fileKey(file)]: { ...prev[fileKey(file)], graphic } }));
            if (graphic) locatePlace(file);
            else clearPlace(file);
        }

        return (
            <>
                <p className="tw-mb-1">
                    <strong>Zaznacz pliki, które mają zostać podpisane kartą kwalifikowaną.</strong>
                </p>
                <p className="tw-text-ps-text-secondary tw-text-ps-sm">
                    Podpisane kopie zapiszę {hasSubfolders ? "w folderach źródłowych" : texts.inFolder} na Dysku Google
                    jako „nazwa_pdp.pdf”. Po kliknięciu „Podpisz” otworzy się ENVI Podpis, gdzie wybierzesz
                    certyfikat i wpiszesz PIN.
                </p>

                {existing.length > 0 && (
                    <Alert variant="warning" className="tw-py-2 tw-text-ps-sm">
                        {texts.thisHasAlready} {pluralSignedFiles(existing.length)} (ostatni: „{existing[0].signedName}”,{" "}
                        {existing[0].signerName}). Kolejny podpis doda nowy plik z datą w nazwie — niczego nie nadpisze.
                    </Alert>
                )}

                {startError && (
                    <Alert variant="danger" className="tw-py-2">
                        <strong>Nie udało się rozpocząć podpisywania.</strong>
                        <br />
                        {startError}
                        <div className="tw-mt-2">
                            <Button size="sm" variant="outline-danger" onClick={loadFiles}>
                                Odśwież listę plików
                            </Button>
                        </div>
                    </Alert>
                )}

                {rows.length > 1 && (
                    <div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-2">
                        <Button size="sm" variant="outline-secondary" disabled={!canSelectAll}
                            onClick={() => setSign(rows, true)}>
                            Zaznacz wszystkie pliki
                        </Button>
                        <Button size="sm" variant="outline-secondary" disabled={selectedFiles.length === 0}
                            onClick={() => setSign(rows, false)}>
                            Odznacz wszystkie pliki
                        </Button>
                    </div>
                )}
                <div className="tw-mb-4">
                    {rows.map((file, index) => {
                        const key = fileKey(file);
                        const choice = selection[key] ?? { sign: source.preselectFiles !== false && !file.folderId && !file.signedNameHint, graphic: file.withGraphic };
                        const isLetter = file.kind === "LETTER_DOC";
                        const startsFolder = hasSubfolders && (index === 0 || rows[index - 1].folderId !== file.folderId);
                        const group = startsFolder ? folders.get(file.folderId) ?? [] : [];
                        const eligible = group.filter((item) => !item.signedNameHint);
                        const select = eligible.some((item) => !selection[fileKey(item)]?.sign);
                        const folderLabel = file.folderPath ?? "Folder główny";
                        const groupAction = select ? "Zaznacz pliki z folderu" : "Odznacz pliki z folderu";
                        return (
                            <React.Fragment key={key}>
                            {startsFolder && (
                                    <div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-mt-4 tw-mb-2 tw-gap-2">
                                        <span className="tw-font-ps-semibold">{folderLabel}</span>
                                        <Button size="sm" variant="outline-secondary"
                                            aria-label={groupAction + " „" + folderLabel + "”"}
                                            disabled={!select && !group.some((item) => selection[fileKey(item)]?.sign)}
                                            onClick={() => setSign(select ? eligible : group, select)}>
                                            {groupAction}
                                        </Button>
                                    </div>
                            )}
                            <div
                                className="tw-border-ps tw-border-solid tw-border-ps-border tw-rounded-ps-md tw-p-2 tw-mb-2"
                                style={{ backgroundColor: choice.sign ? "#f7fbf8" : "transparent" }}
                            >
                                <div
                                    className="tw-flex tw-flex-wrap tw-items-center tw-justify-between"
                                    style={{ gap: "8px 16px" }}
                                >
                                    <div style={{ minWidth: 0, flex: "1 1 260px", wordBreak: "break-word" }}>
                                        <FontAwesomeIcon
                                            icon={isLetter ? faFileLines : faFilePdf}
                                            className={isLetter ? "tw-text-ps-success-fg tw-mr-2" : "tw-text-ps-danger tw-mr-2"}
                                        />
                                        <strong>{file.name}</strong>
                                        {file.signedNameHint && <span className="tw-text-ps-sm tw-text-ps-text-secondary tw-ml-2">ma już podpis - dodamy kolejny</span>}
                                        {isLetter && texts.mainDocBadge && (
                                            <Badge bg="success" className="tw-ml-2">
                                                {texts.mainDocBadge}
                                            </Badge>
                                        )}
                                        <div className="tw-text-ps-sm tw-text-ps-text-secondary">{describeFormat(file)}</div>
                                    </div>
                                    <div className="tw-flex" style={{ gap: "18px" }}>
                                        <Form.Check
                                            type="checkbox"
                                            id={`sign-${key}`}
                                            label="podpisz"
                                            checked={choice.sign}
                                            onChange={(event) => setSign([file], event.target.checked)}
                                        />
                                        <Form.Check
                                            type="checkbox"
                                            id={`graphic-${key}`}
                                            label="grafika"
                                            checked={!source.graphicPlace && file.graphicLocked ? true : choice.graphic}
                                            disabled={(!source.graphicPlace && file.graphicLocked) || !choice.sign}
                                            onChange={(event) => setGraphic(file, event.target.checked)}
                                        />
                                    </div>
                                </div>
                                {source.graphicPlace ? (choice.sign && renderPlace(file)) : file.graphicLocked ? (
                                    <div className="tw-text-ps-sm tw-text-ps-text-secondary tw-mt-1">{texts.lockedGraphicNote}</div>
                                ) : (
                                    choice.sign &&
                                    choice.graphic && (
                                        <div className="tw-text-ps-sm tw-text-ps-text-secondary tw-mt-1">
                                            Grafika trafi do prawego dolnego rogu ostatniej strony.
                                        </div>
                                    )
                                )}
                            </div>
                            </React.Fragment>
                        );
                    })}
                    {!letterFile && texts.noMainDocNote && (
                        <div className="tw-text-ps-sm tw-text-ps-text-secondary">{texts.noMainDocNote}</div>
                    )}
                </div>

                {signable.notSignable.length > 0 && (
                    <div className="tw-mb-4">
                        <div className="tw-text-ps-sm tw-font-ps-semibold tw-text-ps-text-secondary tw-mb-1">Tych plików nie podpiszemy:</div>
                        {signable.notSignable.map((file) => (
                            <div
                                key={file.gdFileId}
                                className="tw-border-ps tw-border-solid tw-border-ps-border tw-rounded-ps-md tw-p-2 tw-mb-1 tw-text-ps-sm tw-text-ps-text-secondary"
                                style={{ backgroundColor: "#f3f4f4", wordBreak: "break-word" }}
                            >
                                <FontAwesomeIcon icon={faFilePdf} className="tw-mr-2" style={{ opacity: 0.45 }} />
                                <span>{file.name}</span>
                                {file.folderPath && <div>{file.folderPath}</div>}
                                <div>{file.reason}</div>
                            </div>
                        ))}
                    </div>
                )}

                {tooManyFiles && (
                    <Alert variant="warning" className="tw-py-2">
                        W jednej paczce możesz podpisać do {maxFiles} plików. Wybrano {selectedFiles.length}.
                    </Alert>
                )}

                {rows.length === 0 ? (
                    <Alert variant="info" className="tw-py-2">
                        Nie ma plików, które można podpisać {texts.inFolder} na Dysku Google. Dodaj pliki i odśwież listę.
                        <div className="tw-mt-2">
                            <Button size="sm" variant="outline-secondary" onClick={loadFiles}>
                                Odśwież listę plików
                            </Button>
                        </div>
                    </Alert>
                ) : (
                    selectedFiles.length === 0 && (
                        <div className="tw-text-ps-sm tw-text-ps-danger">Zaznacz co najmniej jeden plik do podpisu.</div>
                    )
                )}
                {missingPlaces.length > 0 && (
                    <div className="tw-text-ps-sm tw-text-ps-text-secondary" style={{ overflowWrap: "anywhere" }} role="status">
                        {places[fileKey(missingPlaces[0])]?.status === "searching"
                            ? `Sprawdzam plik „${missingPlaces[0].name}”…`
                            : places[fileKey(missingPlaces[0])]?.status === "error"
                              ? "Spróbuj ponownie albo sprawdź komunikat powyżej."
                              : `Wskaż miejsce grafiki w pliku „${missingPlaces[0].name}” albo wyłącz dla niego grafikę.`}
                        {missingPlaces.length > 1 && ` Pozostałe pliki bez miejsca: ${missingPlaces.length - 1}.`}
                    </div>
                )}
            </>
        );
    }

    function renderJob() {
        if (!job) return null;
        const files = state?.files.filter((file) => !file.skipped) ?? [];
        const skipped = state?.files.filter((file) => file.skipped) ?? [];
        const skippedNotice = skipped.length > 0 && (
            <Alert variant="warning">
                <strong>Pominięte pliki ({skipped.length})</strong>
                <ul className="tw-mb-0 tw-mt-1">
                    {skipped.map((file) => (
                        <li key={file.index}>
                            {file.name}
                            {selectedFiles[file.index]?.folderPath && " · " + selectedFiles[file.index].folderPath}
                            {file.skipReason && <div className="tw-text-ps-sm">{file.skipReason}</div>}
                        </li>
                    ))}
                </ul>
            </Alert>
        );
        const expiresAt = state?.expiresAt ?? job.expiresAt;

        const problem = pollProblem && (
            <Alert variant="warning" className="tw-py-2 tw-text-ps-sm">
                Chwilowo nie mam łączności z PS. Próbuję dalej — nic nie klikaj. Podpisywanie w programie trwa
                niezależnie od tego okna.
            </Alert>
        );

        if (status === "created") {
            if (programMissing) {
                return (
                    <>
                        {problem}
                        <Alert variant="warning">
                            <div className="tw-flex tw-items-start" style={{ gap: "10px" }}>
                                <FontAwesomeIcon icon={faTriangleExclamation} className="tw-mt-1" />
                                <div>
                                    <strong>Nie widzę programu ENVI Podpis.</strong>
                                    <div className="tw-mt-1">
                                        Jeśli to Twój pierwszy podpis na tym komputerze, trzeba zainstalować program
                                        (jeden raz): pobierz go, kliknij dwa razy, wróć tu i kliknij „Podpisz”.
                                    </div>
                                </div>
                            </div>
                        </Alert>
                        <div className="tw-flex tw-flex-wrap tw-mb-4" style={{ gap: "10px" }}>
                            <a className="ui-btn ui-btn-primary" href={SigningApi.programDownloadUrl()}>
                                <FontAwesomeIcon icon={faDownload} className="tw-mr-2" />
                                Pobierz program ENVI Podpis
                            </a>
                            <Button variant="outline-success" onClick={startJob}>
                                Mam już program — spróbuj ponownie
                            </Button>
                            <Button variant="outline-secondary" onClick={openUpload}>
                                Wgraj podpisany
                            </Button>
                        </div>
                        <ul className="tw-text-ps-sm tw-text-ps-text-secondary tw-pl-4">
                            <li>
                                Program już się otworzył i coś pokazał? Dokończ w nim — to okno odświeży się samo.
                                Program może też prosić o nowszą wersję: wtedy pobierz ją przyciskiem wyżej.
                            </li>
                            <li>
                                Przeglądarka mogła zapytać „otworzyć ENVI Podpis?”. Zezwól (możesz zaznaczyć „zawsze”).
                                Nie ma okna pytania? <a href={job.protocolUrl}>Otwórz program ręcznie</a>.
                            </li>
                            <li>
                                Podpisujesz kartą i nie możesz zainstalować programu? Użyj „Wgraj podpisany”: podpiszesz
                                plik w innym programie, a tutaj tylko go wgrasz.
                            </li>
                        </ul>
                        <div className="tw-text-ps-sm tw-text-ps-text-secondary">
                            Nadal czekam na program. Zlecenie jest ważne do {formatClock(expiresAt)}.
                        </div>
                    </>
                );
            }
            return (
                <>
                    {problem}
                    <Waiting title="Otwieram program ENVI Podpis…">
                        Jeśli przeglądarka zapyta „otworzyć ENVI Podpis?”, pozwól otworzyć (możesz zaznaczyć „zawsze”).
                        Potem w programie wybierz certyfikat i postępuj według jego instrukcji.
                    </Waiting>
                    <div className="tw-text-ps-sm tw-text-ps-text-secondary">
                        Okno programu się nie pojawiło?{" "}
                        <a href={job.protocolUrl}>Otwórz program jeszcze raz</a>. Zlecenie jest ważne do{" "}
                        {formatClock(expiresAt)}.
                    </div>
                </>
            );
        }

        if (status === "preparing") {
            return (
                <>
                    {problem}
                    <Waiting title="Program przesłał certyfikat. Przygotowuję pliki do podpisu…">
                        Pobieram pliki z Dysku Google i przygotowuję je do podpisu. Przy większej paczce potrwa to dłużej — nic nie
                        klikaj.
                    </Waiting>
                </>
            );
        }

        if (status === "prepared" || status === "finalizing") {
            const finalizing = status === "finalizing";
            return (
                <>
                    {problem}
                    {skippedNotice}
                    {finalizing ? (
                        <Waiting title="Zapisuję podpisane pliki na Dysku…">
                            PIN został przyjęty. Nie zamykaj tego okna, to potrwa chwilę.
                        </Waiting>
                    ) : (
                        <Alert variant="info" role="status">
                            <strong>Pliki są gotowe do podpisu{state?.signer ? ` (podpisze: ${state.signer.name})` : ""}.</strong>
                            <div className="tw-mt-1">
                                Obejrzyj je, porównaj kod kontrolny z kodem w programie ENVI Podpis, a potem wpisz PIN w
                                programie. Jeśli coś się nie zgadza — anuluj. Czekam na Twoje potwierdzenie w programie
                                (zlecenie ważne do {formatClock(expiresAt)}).
                            </div>
                        </Alert>
                    )}

                    {state?.certChangedWarning && (
                        <Alert variant="warning" className="tw-py-2 tw-text-ps-sm">
                            <strong>Uwaga:</strong> ta karta ma inny certyfikat niż ostatnio używany do podpisywania w
                            PS. Jeśli wymieniałeś kartę — to normalne. Jeśli nie, anuluj i sprawdź, czyją kartę
                            włożono.
                        </Alert>
                    )}

                    {files.map((file) => (
                        <div key={file.index} className="tw-border-ps tw-border-solid tw-border-ps-border tw-rounded-ps-md tw-p-4 tw-mb-2" style={{ wordBreak: "break-word" }}>
                            <div className="tw-flex tw-flex-wrap tw-justify-between" style={{ gap: "8px 16px" }}>
                                <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                                    <FontAwesomeIcon icon={faFilePdf} className="tw-text-ps-danger tw-mr-2" />
                                    <strong>{file.name}</strong>
                                    {selectedFiles[file.index]?.folderPath && (
                                        <div className="tw-text-ps-sm tw-text-ps-text-secondary">{selectedFiles[file.index].folderPath}</div>
                                    )}
                                    <div className="tw-text-ps-sm tw-text-ps-text-secondary">
                                        {file.pages ? pluralPages(file.pages) : ""}
                                        {file.withGraphic ? " · z grafiką podpisu" : " · bez grafiki"}
                                    </div>
                                    {file.previewAvailable && (
                                        <a
                                            href={SigningApi.previewUrl(job.jobId, file.index)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="tw-text-ps-sm"
                                        >
                                            Zobacz gotowy PDF w nowej karcie{" "}
                                            <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
                                        </a>
                                    )}
                                </div>
                                {file.checkCode && (
                                    <div className="tw-text-center" style={{ flex: "0 0 auto" }}>
                                        <div className="tw-text-ps-sm tw-text-ps-text-secondary">kod kontrolny</div>
                                        <div
                                            aria-label={`Kod kontrolny ${formatCheckCode(file.checkCode)}`}
                                            style={{
                                                fontFamily: 'ui-monospace, "Cascadia Mono", Consolas, monospace',
                                                fontSize: "1.7rem",
                                                fontWeight: 700,
                                                letterSpacing: ".08em",
                                                lineHeight: 1.1,
                                            }}
                                        >
                                            {formatCheckCode(file.checkCode)}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                    {!finalizing && (
                        <p className="tw-text-ps-sm tw-text-ps-text-secondary tw-mt-2 tw-mb-0">
                            Porównaj kod z kodem w programie ENVI Podpis, potem wpisz PIN w programie.
                        </p>
                    )}
                </>
            );
        }

        if (status === "done") {
            const saved = files.filter((file) => !!file.signedGdFileId);
            return (
                <>
                    <Alert variant="success">
                        <FontAwesomeIcon icon={faCircleCheck} className="tw-mr-2" />
                        <strong>Gotowe. Podpisane pliki są już {selectedFiles.some((file) => file.folderId) ? "w folderach źródłowych" : texts.inFolder} na Dysku Google.</strong>
                        {texts.doneNote && <div className="tw-mt-1">{texts.doneNote}</div>}
                    </Alert>
                    {skippedNotice}
                    {saved.map((file) => (
                        <div key={file.index} className="tw-mb-2" style={{ wordBreak: "break-word" }}>
                            <FontAwesomeIcon icon={faFilePdf} className="tw-text-ps-danger tw-mr-2" />
                            {file.signedUrl ? (
                                <a href={file.signedUrl} target="_blank" rel="noopener noreferrer">
                                    {file.signedName ?? file.name}
                                </a>
                            ) : (
                                <span>{file.signedName ?? file.name}</span>
                            )}
                            {selectedFiles[file.index]?.folderPath && (
                                <div className="tw-text-ps-sm tw-text-ps-text-secondary">{selectedFiles[file.index].folderPath}</div>
                            )}
                        </div>
                    ))}
                </>
            );
        }

        if (status === "expired") {
            return (
                <Alert variant="warning">
                    <strong>Zlecenie podpisu wygasło.</strong>
                    <div className="tw-mt-1">
                        Minął czas na dokończenie podpisywania w programie. Nic nie zostało podpisane ani zapisane.
                        Kliknij „Spróbuj ponownie”.
                    </div>
                </Alert>
            );
        }

        if (status === "failed") {
            return (
                <>
                    <Alert variant="danger">
                        <strong>Podpisywanie się nie udało.</strong>
                        <div className="tw-mt-1">
                            {state?.failureMessage ?? "Coś poszło nie tak po stronie PS."}
                        </div>
                        <div className="tw-mt-1 tw-text-ps-sm">
                            Kliknij „Spróbuj ponownie”. Jeśli błąd się powtarza, użyj „Wgraj podpisany” albo zgłoś problem.
                        </div>
                    </Alert>
                    {skippedNotice}
                </>
            );
        }

        // cancelled
        const explanation = explainCancelReason(state?.cancelReason);
        return (
            <Alert variant="secondary">
                <strong>Podpisywanie przerwane.</strong>
                <div className="tw-mt-1">{explanation.message}</div>
                {explanation.suggestUpload && (
                    <div className="tw-mt-1 tw-text-ps-sm">Użyj „Wgraj podpisany”, żeby dokończyć sprawę bez karty w programie.</div>
                )}
            </Alert>
        );
    }

    function renderBody() {
        if (phase === "loading" || phase === "starting") {
            return (
                <Waiting
                    title={phase === "loading" ? "Wczytuję pliki do podpisu…" : "Zakładam zlecenie podpisu…"}
                >
                    {phase === "loading"
                        ? `Sprawdzam, co leży ${texts.inFolder} na Dysku Google. To trwa kilka sekund.`
                        : "Za chwilę otworzy się program ENVI Podpis."}
                </Waiting>
            );
        }
        if (phase === "loadError") {
            return (
                <Alert variant="danger">
                    <strong>Nie udało się wczytać plików.</strong>
                    <div className="tw-mt-1">{loadError}</div>
                    <div className="tw-mt-1 tw-text-ps-sm">Gdy przyczyna zniknie, kliknij „Spróbuj ponownie”.</div>
                </Alert>
            );
        }
        if (phase === "upload") {
            return (
                <UploadSignedPanel source={source} onUploaded={onUploaded} />
            );
        }
        if (phase === "job") return renderJob();
        return renderSelect();
    }

    function renderFooter() {
        if (phase === "loading") {
            return <Button variant="outline-secondary" onClick={onHide}>Zamknij</Button>;
        }
        if (phase === "starting") return null;
        if (phase === "loadError") {
            return (
                <>
                    <Button variant="outline-secondary" onClick={onHide}>
                        Zamknij
                    </Button>
                    <Button variant="success" onClick={loadFiles}>
                        Spróbuj ponownie
                    </Button>
                </>
            );
        }
        if (phase === "upload") {
            return (
                <>
                    {!startInUpload && (
                        <Button variant="outline-success" onClick={() => (signable ? setPhase("select") : loadFiles())}>
                            Wróć do podpisywania w programie
                        </Button>
                    )}
                    <Button variant="outline-secondary" onClick={onHide}>
                        Zamknij
                    </Button>
                </>
            );
        }
        if (phase === "select") {
            return (
                <>
                    <Button variant="outline-secondary" onClick={onHide}>
                        Zamknij
                    </Button>
                    <Button variant="outline-primary" onClick={openUpload}>
                        Wgraj podpisany
                    </Button>
                    <Button variant="success" disabled={selectedFiles.length === 0 || missingPlaces.length > 0 || tooManyFiles} onClick={startJob}>
                        Podpisz {selectedFiles.length > 0 ? `(${pluralFiles(selectedFiles.length)})` : ""}
                    </Button>
                </>
            );
        }
        // job
        if (status === "finalizing") {
            return <span className="tw-text-ps-text-secondary tw-text-ps-sm">Poczekaj, zapisuję pliki…</span>;
        }
        if (jobActive) {
            return (
                <>
                    {actionError && <span className="tw-text-ps-danger tw-text-ps-sm tw-mr-auto">{actionError}</span>}
                    <Button variant="outline-danger" disabled={cancelling} onClick={cancelFromPs}>
                        {cancelling ? "Anuluję…" : "Anuluj podpisywanie"}
                    </Button>
                </>
            );
        }
        if (status === "done") {
            return (
                <Button variant="success" onClick={onHide}>
                    Zamknij
                </Button>
            );
        }
        const explanation = status === "cancelled" ? explainCancelReason(state?.cancelReason) : null;
        const uploadFirst = explanation?.suggestUpload;
        return (
            <>
                <Button variant="outline-secondary" onClick={onHide}>
                    Zamknij
                </Button>
                <Button variant="outline-secondary" onClick={backToSelection}>
                    Wróć do wyboru plików
                </Button>
                <Button variant={uploadFirst ? "success" : "outline-primary"} onClick={openUpload}>
                    Wgraj podpisany
                </Button>
                {!uploadFirst && (
                    <Button variant="success" onClick={startJob}>
                        Spróbuj ponownie
                    </Button>
                )}
            </>
        );
    }

    const pickerPlace = pickerFile ? places[fileKey(pickerFile)] : undefined;
    return (
        <Modal
            size="lg"
            show
            onHide={closable ? onHide : undefined}
            backdrop={closable ? true : "static"}
            keyboard={closable}
            enforceFocus={false}
            scrollable={phase === "picker"}
        >
            <Modal.Header closeButton={closable}>
                <Modal.Title as="h5">{title}</Modal.Title>
            </Modal.Header>
            {phase === "picker" && pickerFile && pickerPlace?.status === "ready" ? (
                <GraphicPlacePicker
                    fileName={pickerFile.name}
                    search={pickerPlace.search}
                    initial={pickerPlace.placement}
                    // Bez oznaczonego miejsca zaczynamy od ostatniej strony: tam zwykle jest podpis.
                    initialPage={pickerPlace.search.candidates[0]?.page ?? pickerPlace.search.pages.length}
                    loadPage={loadPickerPage}
                    onCancel={() => { setPickerFile(null); setPhase("select"); }}
                    onConfirm={(placement) => {
                        const key = fileKey(pickerFile);
                        setPlaces((prev) => ({ ...prev, [key]: {
                            ...pickerPlace, placement,
                            label: placement === pickerPlace.placement ? pickerPlace.label : undefined,
                        } }));
                        setPickerFile(null);
                        setPhase("select");
                    }}
                >
                    <Stepper current={0} />
                </GraphicPlacePicker>
            ) : (
                <>
                    <Modal.Body>
                        {phase !== "upload" && !jobStopped && <Stepper current={currentStep} />}
                        {phase === "upload" && (
                            <h6 className="tw-mb-2">Wgraj podpisany — plik podpisany poza PS</h6>
                        )}
                        {renderBody()}
                    </Modal.Body>
                    <Modal.Footer>{renderFooter()}</Modal.Footer>
                </>
            )}
        </Modal>
    );
}

/** Okno „PDF z podpisem”. Zawartość montuje się od nowa przy każdym otwarciu (czysty stan). */
export function SignDocumentsModal({
    show,
    ...rest
}: ContentProps & {
    show: boolean;
}) {
    if (!show) return null;
    return <SignDocumentsModalContent {...rest} />;
}
