import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Card, Col, Container, Row } from "react-bootstrap";
import { RepositoryDataItem } from "../../../../Typings/bussinesTypes";
import { FilterableTableProvider, useFilterableTableContext } from "./FilterableTableContext";
import { FilterableTableProps, FilterableTableSnapShot } from "./FilterableTableTypes";
import { useDataScope, loadSnapshot, writeSnapshot, STORAGE_WARNING } from "./tableSnapshot";
import { FilterPanel } from "./FilterPanel";
import { ResultSetTable, ResultSetTableProps } from "./ResultSetTable";
import { Section, SectionNode } from "./Section";
import { ExpandTrigger, ToggleExpandButton } from "./ToggleExpandButton";

/** Wyświetla tablicę z filtrem i modalami CRUD
 * @param title tytuł tabeli (domyślnie pusty)
 * @initialObjects obiekty do wyświetlenia na starcie (domyślnie pusta tablica)
 * @param tableStructure struktura tabeli (nagłówki i atrybuty obiektów do wyświetlenia w kolumnach lub funkcja zwracająca komponenty do wyświetlenia w kolumnach)
 * @param repository repozytorium z danymi
 * @param AddNewButtonComponents komponenty przycisków dodawania nowych obiektów (domyślnie jeden)
 * @param EditButtonComponent komponent przycisku edycji obiektu
 * @param isDeletable czy można usuwać obiekty z tabeli (domyślnie true)
 * @param FilterBodyComponent komponent zawartości filtra
 * @param selectedObjectRoute ścieżka do wyświetlenia szczegółów obiektu
 */
export default function FilterableTable<LeafDataItemType extends RepositoryDataItem>(props: FilterableTableProps<LeafDataItemType>) {
    const scope = useDataScope(props);
    const [instance, setInstance] = useState({ repository: props.repository, version: 0 });
    if (instance.repository !== props.repository) {
        setInstance({ repository: props.repository, version: instance.version + 1 });
        return null;
    }
    const key = `${instance.version}:${props.id}:${scope}`;
    return <TableInstance key={key} {...props} scope={scope} />;
}

function TableInstance<LeafDataItemType extends RepositoryDataItem>({
    scope,
    snapshotScope,
    appearance = "legacy",
    id,
    title,
    showTableHeader = true,
    repository,
    initialSections,
    onInvalidateSections,
    emptyTreeContent,
    tableStructure,
    AddNewButtonComponents = [],
    EditButtonComponent,
    RowActionMenuComponents,
    isDeletable = true,
    isCopyable = false,
    FilterBodyComponent,
    selectedObjectRoute = "",
    initialObjects = undefined,
    onRowClick,
    externalUpdate = 0,
    refreshToken,
    incrementalRows,
    shouldRetrieveDataBeforeEdit = false,
    specialRetrieveActionRoute,
    fixedCriteria,
    resetCriteria,
    autoSearchOnReset = false,
    searchOnMount = false,
    // Dane przekazane przez rodzica mają przy montażu pierwszeństwo przed zapisanym wynikiem.
    snapshotMode = initialObjects === undefined ? "criteria+objects" : "criteria-only",
    sectionsFilterHandlers,
}: FilterableTableProps<LeafDataItemType> & { scope: string }) {
    const snapshotName = `filtersableTableSnapshot_${id}`;

    type Snapshot = FilterableTableSnapShot<LeafDataItemType>;
    const [storageWarning, setStorageWarning] = useState(false);
    const [searchPending, setSearchPending] = useState(false);
    const [resultNumber, setResultNumber] = useState(0);
    const [initial] = useState(() => loadSnapshot<LeafDataItemType>(
        snapshotName, scope, snapshotScope === undefined && !Object.keys(fixedCriteria ?? {}).length
    ));
    const snapshot = useRef(initial);
    const appliedCriteria = useRef(initial.criteria);
    const isTree = initialSections !== undefined || !!sectionsFilterHandlers;
    const [{ objects, sections, dataRevision }, setData] = useState(() => ({
        objects: isTree ? [] : initialObjects ?? (snapshotMode === "criteria-only" ? [] : initial.storedObjects ?? []),
        sections: initialSections ?? [],
        dataRevision: 0,
    }));
    // Nawet ta sama tablica może zawierać rekord zmieniony w miejscu.
    const publish = React.useCallback((change: { objects: React.SetStateAction<LeafDataItemType[]> }
        | { sections: SectionNode<LeafDataItemType>[] }) => {
        setData(previous => {
            const next = "objects" in change
                ? { objects: typeof change.objects === "function" ? change.objects(previous.objects) : change.objects }
                : change;
            return { ...previous, ...next, dataRevision: previous.dataRevision + 1 };
        });
    }, []);
    const setObjects = React.useCallback((objects: React.SetStateAction<LeafDataItemType[]>) => publish({ objects }), [publish]);
    const setSections = (sections: SectionNode<LeafDataItemType>[]) => publish({ sections });
    const [activeRowId, setActiveRowId] = useState(initial.activeRowId ?? 0);
    const [activeSectionId, setActiveSectionId] = useState(initial.activeRowSectionId ?? "");
    const [editingSectionId, setEditingSectionId] = useState("");
    const [globalExpandTrigger, setGlobalExpandTrigger] = useState<ExpandTrigger>(null);
    const pendingScrollRef = useRef<{ id: string; top: number; scrollY: number } | null>(null);

    useLayoutEffect(() => {
        const pending = pendingScrollRef.current;
        if (!pending) return;
        pendingScrollRef.current = null;
        const nextTop = document.getElementById(pending.id)?.getBoundingClientRect().top;
        window.scrollTo(0, pending.scrollY + (nextTop === undefined ? 0 : nextTop - pending.top));
    }, [sections]);

    /** Rekurencyjnie znajduje ścieżkę od korzenia do węzła o podanym ID */
    function findPathToNode(
        nodes: SectionNode<LeafDataItemType>[],
        targetId: string,
        currentPath: string[] = []
    ): string[] | null {
        for (const node of nodes) {
            const newPath = [...currentPath, node.id];
            if (node.id === targetId) {
                return newPath;
            }
            if (node.children.length > 0) {
                const result = findPathToNode(node.children, targetId, newPath);
                if (result) return result;
            }
        }
        return null;
    }

    /** Oblicza zbiór ID sekcji na ścieżce od korzenia do aktywnej sekcji */
    const activePathSet = useMemo(() => {
        if (!activeSectionId || sections.length === 0) return new Set<string>();
        const path = findPathToNode(sections, activeSectionId);
        return new Set(path || []);
    }, [activeSectionId, sections]);

    function save(next: Snapshot) {
        const entry = { ...next, scope };
        if (snapshotMode === "criteria-only") delete entry.storedObjects;
        // Tylko wybór wyprzedza zapis. Kryteria i wyniki pozostają ostatnią zapisaną parą.
        const { activeRowId, activeRowSectionId } = entry;
        snapshot.current = { ...snapshot.current, activeRowId, activeRowSectionId };
        snapshot.current = writeSnapshot(snapshotName, entry);
        return snapshot.current;
    }

    const updateSnapshot = React.useCallback((changes: Partial<Snapshot> = { storedObjects: repository.items }) => {
        try {
            const entry = { ...snapshot.current, ...changes };
            if (changes.storedObjects) entry.criteria = appliedCriteria.current;
            const saved = save(entry);
            if (snapshotMode !== "criteria-only" && entry.storedObjects && !saved.storedObjects)
                setStorageWarning(true);
        } catch (error) {
            if (error instanceof DOMException && error.name === "QuotaExceededError") setStorageWarning(true);
            console.warn(`Nie udało się zapisać snapshotu tabeli ${snapshotName}.`, error);
        }
    }, [repository, snapshotMode, snapshotName, scope]);

    function storeActiveRowId(id: number, sectionId = "") {
        setActiveRowId(id);
        updateSnapshot({ activeRowId: id, activeRowSectionId: sectionId });
    }

    function synchronize(rows: LeafDataItemType[], candidate: number) {
        const selected = candidate ? rows.find(item => item.id === candidate) : undefined;
        repository.items = [...rows];
        repository.currentItems = selected ? [selected] : [];
        setActiveRowId(selected?.id ?? 0);
        return selected?.id ?? 0;
    }

    function saveSearch(next: Snapshot, result?: LeafDataItemType[], cache?: boolean) {
        setStorageWarning(false);
        const { activeRowId: candidate = 0, activeRowSectionId } = snapshot.current;
        const id = result ? synchronize(result, candidate) : candidate;
        if (result && incrementalRows) setResultNumber(previous => previous + 1);
        if (result || isTree) appliedCriteria.current = next.criteria;
        if (cache) repository.saveToSessionStorage();
        return save(id ? { ...next, activeRowId: id, activeRowSectionId } : next);
    }

    const [requests] = useState(() => ({ sequence: 0, dataVersion: 0, mounted: false, stopSpinner: () => {} }));
    useLayoutEffect(() => {
        requests.mounted = true;
        return () => { requests.mounted = false; };
    }, [requests]);

    // Tylko zatwierdzone drzewo dostarcza liści. Wspólne wystąpienia mają jeden wpis po ID.
    function applySections(next: SectionNode<LeafDataItemType>[]) {
        const leaves = new Map<number, LeafDataItemType>();
        function collect(node: SectionNode<LeafDataItemType>) {
            node.leaves?.forEach(item => leaves.set(item.id, item));
            node.children.forEach(collect);
        }
        next.forEach(collect);
        repository.items = [...leaves.values()];
        const { activeRowId: candidate, activeRowSectionId: parent } = snapshot.current;
        const selected = candidate && (!parent || findNodeById(next, parent)?.leaves?.some(item => item.id === candidate))
            ? leaves.get(candidate) : undefined;
        repository.currentItems = selected ? [selected] : [];
        if (candidate && !selected) storeActiveRowId(0);
        if (!next.length) {
            setActiveSectionId("");
            setEditingSectionId("");
        }
        setSections(next);
    }

    const previousUpdate = useRef(externalUpdate);
    useLayoutEffect(() => {
        const changed = previousUpdate.current !== externalUpdate;
        previousUpdate.current = externalUpdate;
        if (changed && !isTree && !initialObjects) return;
        if (changed) {
            ++requests.sequence;
            requests.stopSpinner();
        }
        if (isTree) {
            applySections(initialSections ?? []);
            return;
        }
        const rows = initialObjects ?? objects;
        const selected = synchronize(rows, changed ? activeRowId : initial.activeRowId ?? 0);
        if (changed) {
            setObjects([...rows]);
            updateSnapshot({ activeRowId: selected, storedObjects: rows });
        }
    }, [externalUpdate, onInvalidateSections && initialSections]);

    // Zapis może zakończyć się po zmianie wyboru lub odmontowaniu tabeli.
    const publishFlat = React.useCallback(() => {
        if (!requests.mounted) return;
        ++requests.dataVersion;
        const selected = repository.items.find(item => item.id === snapshot.current.activeRowId);
        repository.currentItems = selected ? [selected] : [];
        const activeRowId = selected?.id ?? 0;
        setActiveRowId(activeRowId);
        setObjects([...repository.items]);
        updateSnapshot({ activeRowId, storedObjects: repository.items });
    }, [repository, requests, updateSnapshot, setObjects]);

    const latestTree = useRef({ sections, activeSectionId });
    useLayoutEffect(() => {
        latestTree.current = { sections, activeSectionId };
    }, [sections, activeSectionId]);

    function handleEditObject(object: LeafDataItemType) {
        if (sectionsFilterHandlers?.onRefreshSections) {
            void refreshSectionsFromHandlers();
            return;
        }
        if (requests.mounted) applySections(editLeaves(latestTree.current.sections, object));
    }

    function handleDeleteObject(objectId: number) {
        if (sectionsFilterHandlers?.onRefreshSections) {
            void refreshSectionsFromHandlers();
            return;
        }
        if (!requests.mounted) return;
        applySections(removeLeafFromSections(latestTree.current.sections, objectId));
        updateSnapshot();
    }

    async function refreshSectionsFromHandlers(): Promise<boolean> {
        if (onInvalidateSections) {
            onInvalidateSections();
            return true;
        }
        const refresh = sectionsFilterHandlers?.onRefreshSections;
        if (!refresh || !requests.mounted) {
            return false;
        }

        const sequence = ++requests.sequence;
        requests.stopSpinner();
        const current = () => requests.mounted && sequence === requests.sequence;
        const criteria = appliedCriteria.current;

        try {
            const refreshedSections = await refresh(criteria, current);
            if (!current()) return false;
            const { activeSectionId, sections } = latestTree.current;
            const anchor = document.getElementById(activeSectionId);
            pendingScrollRef.current = {
                id: activeSectionId,
                top: anchor?.getBoundingClientRect().top ?? 0,
                scrollY: window.scrollY,
            };
            if (activeSectionId && !findPathToNode(refreshedSections, activeSectionId)) {
                const oldPath = findPathToNode(sections, activeSectionId) ?? [];
                const nearestAncestor = oldPath.reverse().find((id) => findPathToNode(refreshedSections, id)) ?? "";
                setActiveSectionId(nearestAncestor);
                setEditingSectionId(nearestAncestor);
            }
            applySections(refreshedSections);
            return true;
        } catch (error) {
            if (!current()) return false;
            console.error("Nie udało się odświeżyć sekcji po zmianie", error);
            return false;
        }
    }

    function removeLeafFromSections(
        nodes: SectionNode<LeafDataItemType>[],
        leafId: number
    ): SectionNode<LeafDataItemType>[] {
        return nodes.map((node) => ({
            ...node,
            children: removeLeafFromSections(node.children, leafId),
            leaves: node.leaves?.filter((leaf) => leaf.id !== leafId),
        }));
    }

    function handleAddSection(sectionDataObject: RepositoryDataItem) {
        void (async () => {
            if (sectionsFilterHandlers?.onRefreshSections) {
                await refreshSectionsFromHandlers();
                return;
            }
            // Gdy dodajemy LIŚĆ (np. zadanie pod sprawą — sekcja ma tablicę leaves),
            // musimy dołożyć go też do repository.items. Inaczej klik w nowy wiersz rzuca
            // "Nie znaleziono elementu" w addToCurrentItems (bez sectionsFilterHandlers
            // nie ma przeładowania z serwera, które normalnie odświeżyłoby items).
            const parentNode = findNodeById(latestTree.current.sections, activeSectionId);
            if (
                parentNode?.leaves &&
                !repository.items.some((item) => item.id === sectionDataObject.id)
            )
                repository.items.push(sectionDataObject as LeafDataItemType);

            setSections(addNode(latestTree.current.sections, activeSectionId, sectionDataObject));
        })();
    }

    function handleEditSection(sectionDataObject: RepositoryDataItem) {
        void (async () => {
            if (sectionsFilterHandlers?.onRefreshSections) {
                await refreshSectionsFromHandlers();
                return;
            }
            setSections(editNode(latestTree.current.sections, activeSectionId, sectionDataObject));
        })();
    }

    function handleDeleteSection() {
        void (async () => {
            if (sectionsFilterHandlers?.onRefreshSections) {
                await refreshSectionsFromHandlers();
                return;
            }
            setSections(deleteNode(latestTree.current.sections, activeSectionId));
        })();
    }

    function handleHeaderClick(sectionNode: SectionNode<LeafDataItemType>) {
        const repository = sectionNode.repository;
        // Ustaw kontekst (tło propaguje się w górę przez activePathSet)
        setActiveSectionId(sectionNode.id);
        // Ustaw fokus edycji (menu widoczne tylko tutaj)
        setEditingSectionId(sectionNode.id);
        // Odznacz wiersz tabeli (liść)
        storeActiveRowId(0);
        //dodaj sectionNode.dataItem do items jeśłi jeszcze tablica nie zawiera tego elementu
        if (!repository.items.some((item) => item.id === sectionNode.dataItem.id))
            repository.items.push(sectionNode.dataItem);
        repository.addToCurrentItems(sectionNode.dataItem.id);
    }

    const handleRowClick = React.useCallback((id: number, parentSectionId?: string) => {
        storeActiveRowId(id, parentSectionId);
        // Ukryj menu sekcji przy kliknięciu w liść (wiersz tabeli)
        setEditingSectionId("");
        // Jeśli przekazano ID sekcji rodzica, ustaw ścieżkę tła
        if (parentSectionId) {
            setActiveSectionId(parentSectionId);
        } else {
            // W trybie bez sekcji (czysta tabela) wyczyść activeSectionId
            setActiveSectionId("");
        }
        repository.addToCurrentItems(id);
        if (onRowClick) {
            onRowClick(repository.currentItems[0]);
        }
    }, [repository, onRowClick, updateSnapshot]);

    if (isTree && !sections.length && emptyTreeContent) return <>{emptyTreeContent}</>;

    return (
        <FilterableTableProvider<LeafDataItemType>
            id={id}
            appearance={appearance}
            objects={objects}
            dataRevision={dataRevision}
            activeRowId={activeRowId}
            activeSectionId={activeSectionId}
            editingSectionId={editingSectionId}
            activePathSet={activePathSet}
            repository={repository}
            sections={sections}
            tableStructure={tableStructure}
            handleAddObject={publishFlat}
            handleEditObject={isTree ? handleEditObject : publishFlat}
            handleCopyObject={publishFlat}
            handleDeleteObject={isTree ? handleDeleteObject : publishFlat}
            setObjects={setObjects}
            setSections={applySections}
            handleAddSection={handleAddSection}
            handleEditSection={handleEditSection}
            handleDeleteSection={handleDeleteSection}
            refreshSectionsAfterMutation={refreshSectionsFromHandlers}
            selectedObjectRoute={selectedObjectRoute}
            EditButtonComponent={EditButtonComponent}
            RowActionMenuComponents={RowActionMenuComponents}
            isDeletable={isDeletable}
            isCopyable={isCopyable}
            externalUpdate={externalUpdate}
            shouldRetrieveDataBeforeEdit={shouldRetrieveDataBeforeEdit}
            specialRetrieveActionRoute={specialRetrieveActionRoute}
            globalExpandTrigger={globalExpandTrigger}
            snapshotMode={snapshotMode}
            sectionsFilterHandlers={sectionsFilterHandlers}
        >
            <Container>
                {storageWarning && <Alert variant="danger" dismissible onClose={() => setStorageWarning(false)}>{STORAGE_WARNING}</Alert>}
                <Row className="align-items-center">
                    <Col>{title && <TableTitle title={title} />}</Col>
                    {AddNewButtonComponents && (
                        <Col md="auto">
                            {AddNewButtonComponents.map((ButtonComponent, index) => (
                                <React.Fragment key={index}>
                                    <ButtonComponent modalProps={{ onAddNew: publishFlat, repository }} />
                                    {index < AddNewButtonComponents.length - 1 && " "}
                                </React.Fragment>
                            ))}
                        </Col>
                    )}
                    {sections.length > 0 && (
                        <Col md="auto">
                            <ToggleExpandButton
                                expandTrigger={globalExpandTrigger}
                                setExpandTrigger={setGlobalExpandTrigger}
                                className="d-flex align-items-center justify-content-center me-3"
                            />
                        </Col>
                    )}
                </Row>
                {FilterBodyComponent && (
                    <Row className="bg-light p-3 rounded-3 mb-3">
                        <FilterPanel<LeafDataItemType>
                            requests={requests}
                            onSearchPending={incrementalRows && setSearchPending}
                            scope={scope}
                            initialCriteria={initial.criteria}
                            refresh={refreshToken === undefined ? undefined : { token: refreshToken, criteria: appliedCriteria.current }}
                            saveSnapshot={saveSearch}
                            FilterBodyComponent={FilterBodyComponent}
                            repository={repository}
                            fixedCriteria={fixedCriteria}
                            resetCriteria={resetCriteria}
                            autoSearchOnReset={autoSearchOnReset}
                            searchOnMount={searchOnMount}
                        />
                    </Row>
                )}
                <Row>
                    <Col>
                        {isTree ? (
                            <Sections
                                onClick={handleHeaderClick}
                                resulsetTableProps={{
                                    showTableHeader: showTableHeader,
                                    onRowClick: handleRowClick,
                                }}
                            />
                        ) : (
                            <>
                                <p className="tekst-muted small">
                                    {objects && `Znaleziono: ${objects.length} pozycji`}
                                </p>
                                <ResultSetTable<LeafDataItemType>
                                    incremental={incrementalRows && { ...incrementalRows, searchPending, resultNumber }}
                                    showTableHeader={showTableHeader}
                                    onRowClick={handleRowClick}
                                />
                            </>
                        )}
                    </Col>
                </Row>
            </Container>
        </FilterableTableProvider>
    );
}

export type SectionsProps<DataItemType extends RepositoryDataItem> = {
    resulsetTableProps: ResultSetTableProps<DataItemType>;
    onClick: (sectionNode: SectionNode<DataItemType>) => void;
};

function Sections<DataItemType extends RepositoryDataItem>({
    resulsetTableProps,
    onClick,
}: SectionsProps<DataItemType>) {
    const { sections } = useFilterableTableContext<DataItemType>();

    return (
        <>
            {sections.map((section) => {
                // Determine if this is a "Card Section" (like Contract) or regular list
                // If it has a border color, Section.tsx will render its own Card style wrapper.
                // We should avoid wrapping it in an extra Bootstrap Card to prevent double margins/padding.
                const isSelfContainedCard = !!section.borderColor;

                if (isSelfContainedCard) {
                    return (
                        <Section<DataItemType>
                            key={section.id}
                            sectionNode={section}
                            resulsetTableProps={resulsetTableProps}
                            onClick={onClick}
                        />
                    );
                }

                // Initial behavior for standard sections
                return (
                    <Card key={section.id} bg="light" border="light">
                        <Section<DataItemType>
                            key={section.id}
                            sectionNode={section}
                            resulsetTableProps={resulsetTableProps}
                            onClick={onClick}
                        />
                    </Card>
                );
            })}
        </>
    );
}

export function TableTitle({ title }: { title: string }) {
    return <h1>{title}</h1>;
}

function editNode<LeafDataItemType extends RepositoryDataItem>(
    nodes: SectionNode<LeafDataItemType>[],
    sectionId: string,
    newData: RepositoryDataItem
): SectionNode<LeafDataItemType>[] {
    return nodes.map((node) => {
        if (node.id !== sectionId)
            return { ...node, children: editNode(node.children, sectionId, newData) };
        const edited = { ...node, dataItem: newData };
        edited.editHandler?.(edited);
        return edited;
    });
}

function editLeaves<Item extends RepositoryDataItem>(nodes: SectionNode<Item>[], edited: Item): SectionNode<Item>[] {
    return nodes.map(node => ({
        ...node,
        children: editLeaves(node.children, edited),
        leaves: node.leaves?.map(leaf => leaf.id === edited.id ? { ...leaf, ...edited } : leaf),
    }));
}

// Funkcja do dodawania nowych węzłów i liści
function findNodeById<LeafDataItemType extends RepositoryDataItem>(
    nodes: SectionNode<LeafDataItemType>[],
    id: string
): SectionNode<LeafDataItemType> | undefined {
    for (const node of nodes) {
        if (node.id === id) return node;
        const found = findNodeById(node.children, id);
        if (found) return found;
    }
    return undefined;
}

function addNode<LeafDataItemType extends RepositoryDataItem>(
    nodes: SectionNode<LeafDataItemType>[],
    parentId: string,
    newData: RepositoryDataItem
): SectionNode<LeafDataItemType>[] {
    return nodes.map((node) => {
        if (node.id === parentId) {
            // Jeśli rodzic ma już liście, dodajemy nowe dane jako liść
            if (node.leaves) {
                const newLeaf = { ...newData } as LeafDataItemType;

                return {
                    ...node,
                    leaves: [...node.leaves, newLeaf],
                };
            }
            const newNodeType = node.childrenNodesType || "";

            // W przeciwnym razie dodajemy nowe dane jako węzeł
            const newChild: SectionNode<LeafDataItemType> = {
                id: newNodeType + newData.id,
                isInAccordion: true,
                level: node.level + 1,
                type: newNodeType,
                repository: node.repository,
                dataItem: newData,
                title: <>nowy tytuł</>,
                children: [],
                leaves: [],
            };

            return {
                ...node,
                children: [...node.children, newChild],
            };
        } else {
            // Nie znaleziono węzła, przeszukujemy dzieci
            return {
                ...node,
                children: addNode(node.children, parentId, newData),
            };
        }
    });
}

function deleteNode<LeafDataItemType extends RepositoryDataItem>(
    nodes: SectionNode<LeafDataItemType>[],
    nodeId: string
): SectionNode<LeafDataItemType>[] {
    return nodes.reduce<SectionNode<LeafDataItemType>[]>((newNodes, node) => {
        if (node.id === nodeId) {
            // Jeśli id węzła pasuje do id, które chcemy usunąć, pomijamy ten węzeł
            return newNodes;
        } else {
            // Jeśli id nie pasuje, przeszukujemy dzieci
            const newNode = {
                ...node,
                children: deleteNode(node.children, nodeId),
            };
            return [...newNodes, newNode];
        }
    }, []);
}
