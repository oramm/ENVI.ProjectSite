import React, { useEffect, useMemo, useState } from "react";
import { Col, ListGroup, Row } from "react-bootstrap";
import { Case, PersonData, Task } from "../../../Typings/bussinesTypes";
import MainSetup from "../../React/MainSetupReact";
import { SpinnerBootstrap } from "../../View/Resultsets/CommonComponents";
import { EditModalHost } from "../../View/Modals/GeneralModalButtons";
import FilterableTable from "../../View/Resultsets/FilterableTable/FilterableTable";
import { SectionNode } from "../../View/Resultsets/FilterableTable/Section";
import { TaskEditModalButton } from "../../TasksGlobal/Modals/TasksGlobalModalButtons";
import { updateCachedTask } from "../../TasksGlobal/TasksGlobal";
import { ContractsWithChildren } from "../../TasksGlobal/TasksGlobalTypes";
import { buildScrumTree } from "../CurrentSprint/buildScrumTree";
import ScrumTaskRow from "../CurrentSprint/ScrumTaskRow";
import ScrumboardApi from "../ScrumboardApi";
import { scrumContractsWithChildrenRepository, scrumMyTasksRepository } from "../ScrumboardController";
import MyTasksFilterPanel, { MyTasksFilter } from "./MyTasksFilterPanel";

/** Zakładka "Moje zadania": zadania zalogowanego użytkownika (lub wybranej osoby dla ADMIN/MANAGER). */
export default function MyTasksTab() {
    const isManager = MainSetup.isRoleAllowed(["ADMIN", "ENVI_MANAGER"]);
    const [persons, setPersons] = useState<PersonData[]>([]);
    const [selectedPerson, setSelectedPerson] = useState<PersonData | undefined>(undefined);
    const [ownerData, setOwnerData] = useState<ContractsWithChildren[]>([]);
    const [fullData, setFullData] = useState<ContractsWithChildren[]>();
    const [fullTree, setFullTree] = useState(false);
    const [onlyMine, setOnlyMine] = useState(false);
    const [hoursFilledOnly, setHoursFilledOnly] = useState(false);
    const [loadedPerson, setLoadedPerson] = useState<PersonData>();
    const [loadedFilter, setLoadedFilter] = useState<MyTasksFilter>();
    const [externalUpdate, setExternalUpdate] = useState(0);
    const [filter, setFilter] = useState<MyTasksFilter>({});
    const selfId = MainSetup.getCurrentUserAsPerson()?.id;
    const filterCaseId = (filter._case as Case | undefined)?.id;

    // Inicjalizacja: lista osób + domyślnie zalogowany na górze
    useEffect(() => {
        async function init() {
            const self = MainSetup.getCurrentUserAsPerson();
            if (!isManager) {
                if (self) {
                    setPersons([self]);
                    setSelectedPerson(self);
                }
                return;
            }
            // pracownicy ENVI + manager z configu (id 386) — te same osoby co w Podsumowaniu/Planowaniu
            const scrumboardPersons = await ScrumboardApi.getPersons();
            const ordered = self
                ? [self, ...scrumboardPersons.filter((p) => p.id !== self.id)]
                : scrumboardPersons;
            setPersons(ordered);
            setSelectedPerson(self ?? ordered[0]);
        }
        init();
    }, [isManager]);

    // Drzewo zadań osoby (tylko gałęzie z jej zadaniami — filtr po stronie serwera).
    // Kontrakt i statusy z panelu filtrów doładowywane z serwera (jak w „Projekty i zadania").
    async function fetchOwnerData(current: () => boolean) {
        const condition: Record<string, unknown> = { _owner: selectedPerson };
        if (filter._contract) condition._contract = filter._contract;
        if (filter.statuses && filter.statuses.length)
            condition.statuses = filter.statuses;
        else condition.statusType = "active";
        return (await scrumContractsWithChildrenRepository.loadItemsFromServerPOST(
            [condition],
            undefined,
            { skipCache: true, current }
        )) as ContractsWithChildren[];
    }

    async function fetchFullData(current: () => boolean) {
        const orConditions = ownerData.map((c) => ({ contractId: c.contract.id, statusType: "active" }));
        return (await scrumContractsWithChildrenRepository.loadItemsFromServerPOST(
            orConditions,
            undefined,
            { skipCache: true, current }
        )) as ContractsWithChildren[];
    }

    useEffect(() => {
        if (!selectedPerson) return;
        let active = true;
        async function load() {
            const result = await fetchOwnerData(() => active);
            if (!active) return;
            setOwnerData(result);
            setFullData(undefined); // unieważnij pełne drzewo poprzedniej osoby / filtra
            setExternalUpdate((n) => n + 1);
            setLoadedPerson(selectedPerson);
            setLoadedFilter(filter);
        }
        load();
        return () => { active = false; };
    }, [selectedPerson, filter]);

    // Pełne drzewo (wszystkie zadania w kontraktach osoby) — ładowane leniwie po włączeniu przełącznika
    useEffect(() => {
        if (!fullTree || fullData !== undefined || ownerData.length === 0) return;
        let active = true;
        async function loadFull() {
            const result = await fetchFullData(() => active);
            if (!active) return;
            setFullData(result);
            setExternalUpdate((n) => n + 1);
        }
        loadFull();
        return () => { active = false; };
    }, [fullTree, ownerData, fullData]);

    const showsFullData = fullTree && fullData !== undefined;
    // nie pokazuj kontraktów zakończonych
    const visible = (source: ContractsWithChildren[]) =>
        source.filter((c) => c.contract.status !== MainSetup.ContractStatuses.FINISHED);
    const data = visible(showsFullData ? fullData : ownerData);

    // PUT z poprzedniego wiersza może wrócić po zamontowaniu tabeli dla nowego filtra.
    const loaded = React.useRef({ ownerData, fullData });
    React.useLayoutEffect(() => {
        loaded.current = { ownerData, fullData };
    }, [ownerData, fullData]);

    // Zmiana filtrów musi wymusić odświeżenie sekcji w FilterableTable
    useEffect(() => {
        setExternalUpdate((n) => n + 1);
    }, [fullTree, onlyMine, hoursFilledOnly]);

    function buildSections(source: ContractsWithChildren[]) {
        return buildScrumTree(source, {
            leavesRepository: scrumMyTasksRepository,
            ownerId: onlyMine ? selfId : undefined,
            hoursFilledOnly,
            caseId: filterCaseId,
        });
    }

    const sections: SectionNode<Task>[] = useMemo(
        () => buildSections(data),
        [data, onlyMine, hoursFilledOnly, selfId, filterCaseId]
    );

    // Po dodaniu, edycji lub usunięciu w drzewie struktura pochodzi z serwera (jak w „Projekty i zadania").
    const sectionsFilterHandlers = {
        onSubmitSections: async () => sections,
        onResetSections: () => sections,
        onRefreshSections: async (_: unknown, current: () => boolean) => {
            const result = showsFullData ? await fetchFullData(current) : await fetchOwnerData(current);
            if (!current()) return [];
            if (showsFullData) {
                const owner = await fetchOwnerData(current);
                if (!current()) return [];
                setOwnerData(owner);
                setFullData(result);
            } else {
                setOwnerData(result);
                setFullData(undefined);
            }
            return buildSections(visible(result));
        },
    };

    const tree = !selectedPerson || loadedPerson !== selectedPerson || loadedFilter !== filter || (fullTree && ownerData.length > 0 && !fullData) ? (
        <SpinnerBootstrap />
    ) : (
        <EditModalHost><FilterableTable<Task>
            id={`scrumMyTasks_${selectedPerson?.id ?? "none"}_${fullTree ? "full" : "own"}`}
            title="Moje zadania"
            emptyTreeContent={!ownerData.length && <div className="text-muted p-3">Brak zadań przypisanych do tej osoby.</div>}
            showTableHeader={false}
            repository={scrumMyTasksRepository}
            EditButtonComponent={TaskEditModalButton}
            initialSections={sections}
            sectionsFilterHandlers={sectionsFilterHandlers}
            snapshotMode="criteria-only"
            externalUpdate={externalUpdate}
            tableStructure={[
                {
                    header: "Zadania",
                    renderTdBody: (task: Task, isActive?: boolean) => (
                        <ScrumTaskRow task={task} isActive={isActive} onChanged={patch => {
                            const latest = loaded.current;
                            if (showsFullData || latest.ownerData !== ownerData)
                                updateCachedTask(latest.ownerData, task.id, patch);
                            if (latest.fullData && (!showsFullData || latest.fullData !== fullData))
                                updateCachedTask(latest.fullData, task.id, patch);
                            if (latest.ownerData !== ownerData || latest.fullData !== fullData)
                                setExternalUpdate(n => n + 1);
                        }} />
                    ),
                    colLg: 11,
                },
            ]}
        /></EditModalHost>
    );

    return (
        <Row>
            <Col md="3">
                <MyTasksFilterPanel
                    onApply={setFilter}
                    toggles={{
                        fullTree,
                        onlyMine,
                        hoursFilledOnly,
                        setFullTree,
                        setOnlyMine,
                        setHoursFilledOnly,
                    }}
                />
                {isManager && (
                    <ListGroup>
                        {persons.map((person) => (
                            <ListGroup.Item
                                key={person.id}
                                action
                                active={person.id === selectedPerson?.id}
                                onClick={() => setSelectedPerson(person)}
                            >
                                {person.name} {person.surname}
                            </ListGroup.Item>
                        ))}
                    </ListGroup>
                )}
            </Col>
            <Col md="9">{tree}</Col>
        </Row>
    );
}
