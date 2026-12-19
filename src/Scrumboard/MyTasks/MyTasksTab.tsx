import React, { useEffect, useMemo, useState } from "react";
import { Col, ListGroup, Row } from "react-bootstrap";
import { Case, PersonData, Task } from "../../../Typings/bussinesTypes";
import MainSetup from "../../React/MainSetupReact";
import { SpinnerBootstrap } from "../../View/Resultsets/CommonComponents";
import FilterableTable from "../../View/Resultsets/FilterableTable/FilterableTable";
import { SectionNode } from "../../View/Resultsets/FilterableTable/Section";
import { TaskEditModalButton } from "../../TasksGlobal/Modals/TasksGlobalModalButtons";
import { useScrumTreeData } from "../useScrumTreeData";
import { buildScrumTree } from "../CurrentSprint/buildScrumTree";
import ScrumTaskRow from "../CurrentSprint/ScrumTaskRow";
import ScrumboardApi from "../ScrumboardApi";
import { scrumMyTasksRepository } from "../ScrumboardController";
import MyTasksFilterPanel, { MyTasksFilter } from "./MyTasksFilterPanel";

/** Zakładka "Moje zadania": zadania zalogowanego użytkownika (lub wybranej osoby dla ADMIN/MANAGER). */
export default function MyTasksTab() {
    const isManager = MainSetup.isRoleAllowed(["ADMIN", "ENVI_MANAGER"]);
    const [persons, setPersons] = useState<PersonData[]>([]);
    const [selectedPerson, setSelectedPerson] = useState<PersonData | undefined>(undefined);
    const [fullTree, setFullTree] = useState(false);
    const [onlyMine, setOnlyMine] = useState(false);
    const [hoursFilledOnly, setHoursFilledOnly] = useState(false);
    const [externalUpdate, setExternalUpdate] = useState(0);
    const [filter, setFilter] = useState<MyTasksFilter>({});
    const selfId = MainSetup.getCurrentUserAsPerson()?.id;
    const filterCaseId = (filter._case as Case | undefined)?.id;

    // Inicjalizacja: lista osób + domyślnie zalogowany na górze
    useEffect(() => {
        let active = true;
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
            if (!active) return;
            const ordered = self
                ? [self, ...scrumboardPersons.filter((p) => p.id !== self.id)]
                : scrumboardPersons;
            setPersons(ordered);
            setSelectedPerson(self ?? ordered[0]);
        }
        init();
        return () => { active = false; };
    }, [isManager]);

    // Drzewo zadań osoby (tylko gałęzie z jej zadaniami — filtr po stronie serwera).
    // Kontrakt i statusy z panelu filtrów doładowywane z serwera (jak w „Projekty i zadania").
    const ownerQuery = useMemo(() => {
        if (!selectedPerson) return;
        const condition: Record<string, unknown> = { _owner: selectedPerson };
        if (filter._contract) condition._contract = filter._contract;
        if (filter.statuses?.length) condition.statuses = filter.statuses;
        else condition.statusType = "active";
        return [condition];
    }, [selectedPerson, filter]);
    const ownerData = useScrumTreeData(ownerQuery);
    const fullQuery = useMemo(() => ownerData?.length
        ? ownerData.map(c => ({ contractId: c.contract.id, statusType: "active" }))
        : undefined, [ownerData]);
    const fullData = useScrumTreeData(fullQuery, fullTree);
    const currentData = fullTree && fullQuery ? fullData : ownerData;
    const data = (currentData ?? []).filter(
        (c) => c.contract.status !== MainSetup.ContractStatuses.FINISHED
    );

    // Zmiana filtrów musi wymusić odświeżenie sekcji w FilterableTable
    useEffect(() => {
        setExternalUpdate((n) => n + 1);
    }, [fullTree, onlyMine, hoursFilledOnly]);

    const sections: SectionNode<Task>[] = useMemo(
        () =>
            buildScrumTree(data, {
                ownerId: onlyMine ? selfId : undefined,
                hoursFilledOnly,
                caseId: filterCaseId,
            }),
        [data, onlyMine, hoursFilledOnly, selfId, filterCaseId]
    );

    const tree = !currentData ? (
        <SpinnerBootstrap />
    ) : (
        <FilterableTable<Task>
            id={`scrumMyTasks_${selectedPerson?.id ?? "none"}_${fullTree ? "full" : "own"}`}
            title="Moje zadania"
            emptyTreeContent={!ownerData?.length && (
                <div className="text-muted p-3">Brak zadań przypisanych do tej osoby.</div>
            )}
            showTableHeader={false}
            repository={scrumMyTasksRepository}
            EditButtonComponent={TaskEditModalButton}
            initialSections={sections}
            snapshotMode="criteria-only"
            externalUpdate={externalUpdate}
            tableStructure={[
                {
                    header: "Zadania",
                    renderTdBody: (task: Task, isActive?: boolean) => (
                        <ScrumTaskRow task={task} isActive={isActive} />
                    ),
                    colLg: 11,
                },
            ]}
        />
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
