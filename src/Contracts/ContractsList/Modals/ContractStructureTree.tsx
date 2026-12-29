import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Form, Modal, Spinner } from "../../../View/ui";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronDown, faChevronRight, faFolder } from "@fortawesome/free-solid-svg-icons";
import { useFormContext } from "../../../View/Modals/FormContext";
import { UniquenessIcon } from "../../../View/Modals/CommonFormComponents/BussinesObjectSelectors";
import { fetchContractTemplatesTree } from "./contractTemplatesTreeService";
import { ContractSharedCandidate, fetchContractSharedCandidates } from "./contractSharedCandidatesService";
import {
    ContractTemplatesTree,
    ContractType,
    MilestoneSelectionItem,
    OwnMilestoneSelectionItem,
    MilestoneTypeTreeNode,
    OptionalContractFolderKey,
} from "../../../../Typings/bussinesTypes";

/**
 * Drzewo struktury tworzonej razem z umową: kamienie milowe -> sprawy, plus
 * osobna sekcja folderów na Dysku niebędących sprawami.
 *
 * Pozycją drzewa jest TYP, nie szablon — dzięki temu widać cały słownik
 * dostępny dla typu umowy, a nie tylko pozycje mające szablon. Zaznaczone
 * startowo jest dokładnie to, co powstaje dziś automatycznie; regułę liczy
 * serwer (isCheckedByDefault) i nie wolno jej tu odtwarzać.
 *
 * Renderowany tylko przy dodawaniu umowy.
 */

/** Dopiski, których serwer nie musi znać — to czysto UI-owa podpowiedź. */
const FOLDER_HINTS: Partial<Record<OptionalContractFolderKey, string>> = {
    MEETING_PROTOCOLS: "Jeśli nie utworzysz teraz, folder powstanie sam przy pierwszej notatce ze spotkania.",
};

/** Kamienie milowe wyróżnione rozmiarem — sprawy zostają w rozmiarze bazowym. */
const MILESTONE_LABEL_STYLE: React.CSSProperties = { fontSize: "1.0625rem" };

/**
 * Wiersz z checkboxem — wspólny dla kamieni, spraw i folderów.
 * Rodzaju pozycji nie oznaczamy ikoną: kamienie od spraw odróżnia wcięcie
 * i rozmiar tekstu, a foldery są w osobnej sekcji. Ikona zostaje tylko tam,
 * gdzie niesie treść, czyli przy folderach na Dysku.
 */
function CheckRow({
    id,
    checked,
    muted,
    icon,
    labelClassName = "",
    labelStyle,
    onChange,
    children,
}: {
    id: string;
    checked: boolean;
    muted?: boolean;
    icon?: typeof faFolder;
    labelClassName?: string;
    labelStyle?: React.CSSProperties;
    onChange: (checked: boolean) => void;
    children: React.ReactNode;
}) {
    return (
        <div className="tw-flex tw-items-start">
            {icon && (
                <span
                    className="tw-text-ps-text-secondary tw-mr-2"
                    style={{ width: "1.1rem", display: "inline-block", textAlign: "center" }}
                >
                    <FontAwesomeIcon icon={icon} title="folder na Dysku" size="sm" />
                </span>
            )}
            <Form.Check type="checkbox" id={id}>
                <Form.Check.Input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
                <Form.Check.Label className={`${muted ? "tw-text-ps-text-secondary" : ""} ${labelClassName}`.trim()} style={labelStyle}>
                    {children}
                </Form.Check.Label>
            </Form.Check>
        </div>
    );
}

/** Etykieta typu: numer folderu, nazwa typu, ikona unikalności, nazwa szablonu pod spodem. */
function TypeLabel({
    folderNumber,
    typeName,
    isUnique,
    templateName,
}: {
    folderNumber: string;
    typeName: string;
    isUnique: boolean;
    templateName: string;
}) {
    return (
        <>
            {folderNumber} {typeName}
            <UniquenessIcon isUnique={isUnique} />
            {templateName && <div className="tw-text-ps-text-secondary tw-text-ps-sm">{templateName}</div>}
        </>
    );
}

function sourceContractLabel(candidate: ContractSharedCandidate): string {
    return [...new Set([candidate.sourceContractOurId, candidate.sourceContractAlias, candidate.sourceContractName]
        .filter(Boolean))].join(" · ") || "Kontrakt " + candidate.sourceContractId;
}

export function ContractStructureTree() {
    const {
        setValue,
        watch,
        formState: { errors },
    } = useFormContext();

    const contractTypeId = (watch("_type") as ContractType | undefined)?.id;
    const selection = (watch("_milestonesSelection") as MilestoneSelectionItem[] | undefined) ?? [];
    const projectOurId = watch("_project")?.ourId as string | undefined;
    const selectedFolders = (watch("_contractFoldersSelection") as OptionalContractFolderKey[] | undefined) ?? [];

    const [tree, setTree] = useState<ContractTemplatesTree | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [expanded, setExpanded] = useState<Set<number>>(new Set());
    const [reloadToken, setReloadToken] = useState(0);
    const [candidates, setCandidates] = useState<ContractSharedCandidate[]>([]);
    const [candidatesLoading, setCandidatesLoading] = useState(false);
    const [candidatesError, setCandidatesError] = useState<string | null>(null);
    const [reloadCandidates, setReloadCandidates] = useState(0);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [pickedMilestoneId, setPickedMilestoneId] = useState<number | null>(null);

    // Pamięć spraw odznaczonych razem z kamieniem: ponowne zaznaczenie kamienia
    // przywraca to, co użytkownik miał, a nie zestaw domyślny. Ref, nie state —
    // nie ma powodować re-renderu. GeneralModalContent montuje się od nowa przy
    // każdym otwarciu modala, więc pamięć resetuje się per sesja formularza.
    const rememberedCasesRef = useRef<Map<number, number[]>>(new Map());
    // Drzewo per typ umowy — przełączanie typu tam i z powrotem nie odpytuje serwera.
    const cacheRef = useRef<Map<number, ContractTemplatesTree>>(new Map());

    function writeSelection(next: MilestoneSelectionItem[]) {
        setValue("_milestonesSelection", next, { shouldValidate: true });
    }

    useEffect(() => {
        if (!contractTypeId) {
            setTree(null);
            setErrorMessage(null);
            setExpanded(new Set());
            writeSelection([]);
            setValue("_contractFoldersSelection", []);
            return;
        }

        const applyTree = (loaded: ContractTemplatesTree) => {
            setTree(loaded);
            setErrorMessage(null);
            setExpanded(new Set());
            rememberedCasesRef.current = new Map();
            writeSelection(
                loaded.milestoneTypes
                    .filter((node) => node.isCheckedByDefault)
                    .map((node) => ({
                        milestoneTypeId: node.milestoneTypeId,
                        caseTypeIds: node.caseTypes
                            .filter((caseType) => caseType.isCheckedByDefault)
                            .map((caseType) => caseType.caseTypeId),
                    })),
            );
            setValue(
                "_contractFoldersSelection",
                loaded.optionalFolders.filter((folder) => folder.isDefault).map((folder) => folder.key),
            );
            setValue("_contractStructureTreeUnavailable", false, { shouldValidate: true });
        };

        const cached = cacheRef.current.get(contractTypeId);
        if (cached) {
            applyTree(cached);
            return;
        }

        let cancelled = false;
        setTree(null);
        setErrorMessage(null);

        fetchContractTemplatesTree(contractTypeId)
            .then((loaded) => {
                if (cancelled) return;
                cacheRef.current.set(contractTypeId, loaded);
                applyTree(loaded);
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                setErrorMessage(err instanceof Error ? err.message : "Nieznany błąd");
            });

        return () => {
            cancelled = true;
        };
    }, [contractTypeId, reloadToken, setValue]);

    const hasTenderType = tree?.milestoneTypes.some((node) => node.milestoneTypeId === 5) ?? false;
    useEffect(() => {
        setCandidates([]);
        setPickedMilestoneId(null);
        setCandidatesError(null);
        setCandidatesLoading(false);
        // A candidate and its revision belong to one project/type snapshot.
        const current = (watch("_milestonesSelection") as MilestoneSelectionItem[] | undefined) ?? [];
        if (current.some((item) => item.mode === "shared")) {
            writeSelection(current.filter((item) => item.mode !== "shared"));
            setValue("_creationRequestId", undefined);
        }
        if (!projectOurId || !contractTypeId || !hasTenderType) return;

        let cancelled = false;
        setCandidatesLoading(true);
        fetchContractSharedCandidates(projectOurId, contractTypeId)
            .then((items) => { if (!cancelled) setCandidates(items); })
            .catch((error: unknown) => {
                if (!cancelled) setCandidatesError(error instanceof Error ? error.message : "Nieznany błąd");
            })
            .finally(() => { if (!cancelled) setCandidatesLoading(false); });
        return () => { cancelled = true; };
    }, [projectOurId, contractTypeId, hasTenderType, reloadCandidates, setValue]);

    useEffect(() => { setPickerOpen(false); }, [projectOurId, contractTypeId, hasTenderType]);

    function openPicker() {
        const current = selection.find(item => item.milestoneTypeId === 5);
        setPickedMilestoneId(current?.mode === "shared" ? current.milestoneId : null);
        setPickerOpen(true);
    }

    function toggleExpanded(milestoneTypeId: number) {
        setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(milestoneTypeId)) next.delete(milestoneTypeId);
            else next.add(milestoneTypeId);
            return next;
        });
    }

    function toggleMilestone(node: MilestoneTypeTreeNode, checked: boolean) {
        if (node.milestoneTypeId === 5) {
            setValue("_creationRequestId", undefined);
            setPickerOpen(false);
        }
        if (checked) {
            const remembered = rememberedCasesRef.current.get(node.milestoneTypeId);
            const caseTypeIds =
                remembered ??
                node.caseTypes.filter((caseType) => caseType.isCheckedByDefault).map((caseType) => caseType.caseTypeId);
            writeSelection([...selection, { milestoneTypeId: node.milestoneTypeId, caseTypeIds }]);
            // Zaznaczenie rozwija, żeby od razu było widać, co powstanie w środku
            setExpanded((prev) => new Set(prev).add(node.milestoneTypeId));
            return;
        }

        const current = selection.find((item) => item.milestoneTypeId === node.milestoneTypeId);
        if (current && current.mode !== "shared") rememberedCasesRef.current.set(node.milestoneTypeId, current.caseTypeIds);
        writeSelection(selection.filter((item) => item.milestoneTypeId !== node.milestoneTypeId));
    }

    function selectTender(node: MilestoneTypeTreeNode, choice: string) {
        const current = selection.find((item) => item.milestoneTypeId === 5);
        if (current && current.mode !== "shared") rememberedCasesRef.current.set(5, current.caseTypeIds);
        const other = selection.filter((item) => item.milestoneTypeId !== 5);
        if (choice === "own") {
            const caseTypeIds = rememberedCasesRef.current.get(5) ??
                node.caseTypes.filter((item) => item.isCheckedByDefault).map((item) => item.caseTypeId);
            writeSelection([...other, { milestoneTypeId: 5, caseTypeIds }]);
            setExpanded((previous) => new Set(previous).add(5));
        } else if (choice.startsWith("shared:")) {
            const candidate = candidates.find((item) => item.milestoneId === Number(choice.slice(7)));
            if (!candidate) return;
            writeSelection([...other, {
                mode: "shared", milestoneTypeId: 5, milestoneId: candidate.milestoneId,
                expectedRevision: candidate.expectedRevision,
            }]);
            setValue("_creationRequestId", crypto.randomUUID());
        } else {
            writeSelection(other);
        }
        if (!choice.startsWith("shared:")) setValue("_creationRequestId", undefined);
    }

    function toggleCase(node: MilestoneTypeTreeNode, caseTypeId: number, checked: boolean) {
        const current = selection.find((item): item is OwnMilestoneSelectionItem =>
            item.milestoneTypeId === node.milestoneTypeId && item.mode !== "shared");

        if (!current) {
            // Sprawa w niezaznaczonym kamieniu zaznacza też kamień, ale bierze
            // WYŁĄCZNIE wskazaną sprawę — użytkownik wskazał konkretną pozycję.
            if (!checked) return;
            writeSelection([...selection, { milestoneTypeId: node.milestoneTypeId, caseTypeIds: [caseTypeId] }]);
            return;
        }

        const caseTypeIds = checked
            ? [...current.caseTypeIds, caseTypeId]
            : current.caseTypeIds.filter((id) => id !== caseTypeId);

        writeSelection(
            selection.map((item) => (item === current ? { ...item, caseTypeIds } : item)),
        );
    }

    function toggleFolder(key: OptionalContractFolderKey, checked: boolean) {
        setValue(
            "_contractFoldersSelection",
            checked ? [...selectedFolders, key] : selectedFolders.filter((item) => item !== key),
        );
    }

    /** Awaryjne wyjście: bez tego awaria endpointu zablokowałaby rejestrację umów. */
    function skipTree() {
        setValue("_contractStructureTreeUnavailable", true);
        setValue("_milestonesSelection", undefined, { shouldValidate: true });
        setValue("_contractFoldersSelection", undefined);
        setValue("_creationRequestId", undefined);
    }

    if (!contractTypeId)
        return (
            <div className="tw-text-ps-text-secondary tw-text-ps-sm tw-mt-4" data-testid="structure-tree-no-type">
                Najpierw wybierz typ umowy — pojawi się lista kamieni milowych i spraw do utworzenia.
            </div>
        );

    if (errorMessage)
        return (
            <Alert variant="warning" className="tw-mt-4" data-testid="structure-tree-error">
                Nie udało się wczytać struktury umowy: {errorMessage}
                <div className="tw-mt-2 tw-flex tw-gap-2">
                    <Button size="sm" variant="outline-secondary" onClick={() => setReloadToken((t) => t + 1)}>
                        Ponów
                    </Button>
                    <Button size="sm" variant="outline-secondary" onClick={skipTree}>
                        Utwórz domyślną strukturę
                    </Button>
                </div>
            </Alert>
        );

    if (!tree)
        return (
            <div className="tw-mt-4 tw-text-ps-text-secondary tw-text-ps-sm tw-flex tw-items-center tw-gap-1" data-testid="structure-tree-loading">
                <Spinner animation="border" size="sm" />
                <span>Wczytuję strukturę umowy…</span>
            </div>
        );

    const tenderNode = tree.milestoneTypes.find(node => node.milestoneTypeId === 5);

    return (
        <>
            <Form.Group className="tw-mt-4" controlId="_milestonesSelection">
                <Form.Label>Kamienie milowe i sprawy umowy</Form.Label>
                {/* MilestonesController.createFolders tworzy podfoldery przez
                    CaseTypeRepository.findByMilestoneType, które nie filtruje ani
                    po IsDefault, ani po IsSubCaseOnly - folder powstaje dla
                    KAŻDEGO typu spraw kamienia. */}
                <div className="tw-text-ps-text-secondary tw-text-ps-sm tw-mb-2" data-testid="structure-tree-folders-note">
                    Przy tworzeniu własnego kamienia powstaną na Dysku podfoldery wszystkich jego typów spraw,
                    także tych niezaznaczonych. Odznaczenie sprawy pomija samą sprawę; folder pozostaje pusty.
                </div>
                <div data-testid="structure-tree">
                    {tree.milestoneTypes.map((node) => {
                        const current = selection.find((item) => item.milestoneTypeId === node.milestoneTypeId);
                        const selectedCaseIds = current && current.mode !== "shared" ? current.caseTypeIds : [];
                        const isExpanded = expanded.has(node.milestoneTypeId) && current?.mode !== "shared";

                        return (
                            <div key={node.milestoneTypeId}>
                                <div className="tw-flex tw-items-start">
                                    <Button
                                        variant="link"
                                        size="sm"
                                        className="tw-p-0 tw-mr-1 tw-text-ps-text-secondary"
                                        style={{
                                            width: "1.2rem",
                                            visibility: node.caseTypes.length && current?.mode !== "shared" ? "visible" : "hidden",
                                        }}
                                        onClick={() => toggleExpanded(node.milestoneTypeId)}
                                        aria-label={isExpanded ? "Zwiń" : "Rozwiń"}
                                        aria-expanded={isExpanded}
                                        type="button"
                                    >
                                        <FontAwesomeIcon icon={isExpanded ? faChevronDown : faChevronRight} size="sm" />
                                    </Button>
                                    <CheckRow
                                        id={`milestoneType-${node.milestoneTypeId}`}
                                        checked={!!current}
                                        muted={!node.hasTemplate}
                                        labelClassName="tw-font-ps-semibold"
                                        labelStyle={MILESTONE_LABEL_STYLE}
                                        onChange={(checked) => toggleMilestone(node, checked)}
                                    >
                                        <TypeLabel
                                            folderNumber={node.folderNumber}
                                            typeName={node.typeName}
                                            isUnique={node.isUniquePerContract}
                                            templateName={node.templateName}
                                        />
                                    </CheckRow>
                                    {node.milestoneTypeId === 5 && current && current.mode !== "shared" && (
                                        <Button size="sm" variant="outline-secondary" className="tw-ml-2 tw-shrink-0"
                                            disabled={!projectOurId} onClick={openPicker}>
                                            Wybierz wspólny…
                                        </Button>
                                    )}
                                </div>
                                {node.milestoneTypeId === 5 && current?.mode === "shared" && (
                                    <div className="tw-ml-6 tw-pl-4 tw-mt-1 tw-mb-2" data-testid="shared-tender-result">
                                        <div>Wspólny z kontraktem: <strong>{(() => {
                                            const candidate = candidates.find(item => item.milestoneId === current.milestoneId);
                                            return candidate ? sourceContractLabel(candidate) : "Kamień " + current.milestoneId;
                                        })()}</strong></div>
                                        <div className="tw-text-ps-sm tw-text-ps-text-secondary">Ta umowa będzie korzystać z istniejącego kamienia i jego spraw.
                                            Serwer przygotuje i sprawdzi skrót do wspólnego folderu. Uprawnienia użytkowników Google są odrębne.</div>
                                        <div className="tw-flex tw-flex-wrap tw-gap-2 tw-mt-1">
                                            <Button size="sm" variant="outline-secondary" onClick={openPicker}>Zmień</Button>
                                            <Button size="sm" variant="link" onClick={() => selectTender(node, "own")}>Utwórz własny zamiast wspólnego</Button>
                                        </div>
                                    </div>
                                )}

                                {isExpanded && (
                                    <div className="tw-ml-6 tw-pl-4">
                                        {node.caseTypes.map((caseType) => (
                                            <CheckRow
                                                key={caseType.caseTypeId}
                                                id={`caseType-${caseType.caseTypeId}`}
                                                checked={selectedCaseIds.includes(caseType.caseTypeId)}
                                                muted={!caseType.hasTemplate}
                                                onChange={(checked) => toggleCase(node, caseType.caseTypeId, checked)}
                                            >
                                                <TypeLabel
                                                    folderNumber={caseType.folderNumber}
                                                    typeName={caseType.typeName}
                                                    isUnique={caseType.isUniquePerMilestone}
                                                    templateName={caseType.templateName}
                                                />
                                            </CheckRow>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
                {errors._milestonesSelection && (
                    <div className="tw-text-ps-sm tw-text-ps-danger tw-mt-1" data-testid="structure-tree-error-message">
                        {errors._milestonesSelection.message as string}
                    </div>
                )}
            </Form.Group>

            <Form.Group className="tw-mt-4">
                <Form.Label>Dodatkowe foldery na Dysku</Form.Label>
                <div data-testid="optional-folders">
                    {tree.optionalFolders.map((folder) => (
                        <div key={folder.key}>
                            <CheckRow
                                icon={faFolder}
                                id={`folder-${folder.key}`}
                                checked={selectedFolders.includes(folder.key)}
                                onChange={(checked) => toggleFolder(folder.key, checked)}
                            >
                                {folder.name}
                            </CheckRow>
                            {FOLDER_HINTS[folder.key] && (
                                <div className="tw-text-ps-text-secondary tw-text-ps-sm tw-ml-6 tw-pl-2">{FOLDER_HINTS[folder.key]}</div>
                            )}
                        </div>
                    ))}
                </div>
            </Form.Group>
            {tenderNode && <Modal show={pickerOpen} onHide={() => setPickerOpen(false)} size="lg"
                aria-labelledby="shared-tender-picker-title">
                <Modal.Header closeButton><Modal.Title id="shared-tender-picker-title">Wybierz wspólny kamień</Modal.Title></Modal.Header>
                <Modal.Body>
                    <p>Wybierz istniejący kamień „Przetarg – obsługa” z tego projektu.
                        Nowa umowa będzie korzystać z jego spraw i zadań. Przypięcie zostanie zapisane razem z umową.</p>
                    {candidatesLoading && <div role="status"><Spinner animation="border" size="sm" className="tw-mr-2" />Szukam wspólnych kamieni w tym projekcie…</div>}
                    {candidatesError && <Alert variant="warning">Nie udało się wczytać wspólnych kamieni: {candidatesError}</Alert>}
                    {!candidatesLoading && !candidatesError && !candidates.length &&
                        <p className="tw-text-ps-text-secondary">Brak dostępnego wspólnego kamienia dla tego projektu i typu umowy.</p>}
                    {!candidatesLoading && !candidatesError && candidates.length > 0 && <fieldset>
                        <legend className="tw-text-ps-lg">Dostępne kamienie</legend>
                        {candidates.map(candidate => <div className="tw-border-ps tw-border-solid tw-border-ps-border tw-rounded-ps-md tw-p-2 tw-mb-2" key={candidate.milestoneId}>
                            <Form.Check type="radio" name="shared-tender-candidate" id={"shared-tender-" + candidate.milestoneId}
                                checked={pickedMilestoneId === candidate.milestoneId}
                                onChange={() => setPickedMilestoneId(candidate.milestoneId)}
                                label={<><strong>{sourceContractLabel(candidate)}</strong>
                                    <div className="tw-text-ps-sm tw-text-ps-text-secondary">{candidate.milestoneName || "Przetarg – obsługa"} · Kamień #{candidate.milestoneId}</div></>} />
                        </div>)}
                    </fieldset>}
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="outline-secondary" className="tw-mr-auto" disabled={candidatesLoading}
                        onClick={() => setReloadCandidates(value => value + 1)}>Odśwież wspólne kamienie</Button>
                    <Button variant="secondary" onClick={() => setPickerOpen(false)}>Anuluj</Button>
                    <Button variant="primary" disabled={candidatesLoading || !!candidatesError || !candidates.some(item => item.milestoneId === pickedMilestoneId)}
                        onClick={() => {
                            if (pickedMilestoneId === null) return;
                            selectTender(tenderNode, "shared:" + pickedMilestoneId);
                            setPickerOpen(false);
                        }}>Użyj wybranego kamienia</Button>
                </Modal.Footer>
            </Modal>}
        </>
    );
}
