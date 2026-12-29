import React, { useEffect, useMemo, useState } from "react";
import { Alert, Card } from "../../../../View/ui";
import { Task } from "../../../../../Typings/bussinesTypes";
import ToolsDate from "../../../../React/Tools/ToolsDate";
import { SpinnerBootstrap, TaskStatusBadge } from "../../../../View/Resultsets/CommonComponents";
import FilterableTable from "../../../../View/Resultsets/FilterableTable/FilterableTable";
import { tasksRepository } from "../../ContractsController";
import { useContractDetails } from "../ContractDetailsContext";
import { TaskEditModalButton } from "./Modals/TaskModalButtons";
import { TasksFilterBody } from "./TasksFilterBody";

/** Zadania umowy. Nowe zadanie dodaje się na ekranie Zadania, bo tam wybiera się sprawę, do której należy. */
export default function Tasks() {
    const { contract } = useContractDetails();
    const [tasks, setTasks] = useState<Task[]>();
    const [error, setError] = useState(false);
    const fixedCriteria = useMemo(() => ({ contractId: contract?.id }), [contract?.id]);

    useEffect(() => {
        if (!contract?.id) return;
        let isMounted = true;
        tasksRepository.loadItemsFromServerPOST([{ contractId: contract.id }], undefined, { current: () => isMounted })
            .then(() => { if (isMounted) setTasks([...tasksRepository.items]); })
            .catch(() => { if (isMounted) setError(true); });
        return () => { isMounted = false; };
    }, [contract?.id]);

    if (error) return <Alert variant="danger">Nie udało się pobrać zadań umowy.</Alert>;
    if (!contract || !tasks) return <div>Ładowanie zadań... <SpinnerBootstrap /></div>;

    return (
        <Card>
            <Card.Body>
                <FilterableTable<Task>
                    id="tasks"
                    snapshotScope={String(contract.id)}
                    title="Zadania" embedded
                    initialObjects={tasks}
                    repository={tasksRepository}
                    fixedCriteria={fixedCriteria}
                    autoSearchOnReset
                    FilterBodyComponent={TasksFilterBody}
                    EditButtonComponent={TaskEditModalButton}
                    tableStructure={[
                        { header: "Nazwa", objectAttributeToShow: "name", colMd: 3 },
                        { header: "Opis", objectAttributeToShow: "description", colMd: 4 },
                        { header: "Termin", objectAttributeToShow: "deadline", colMd: 1 },
                        {
                            header: "Status",
                            colMd: 2,
                            renderTdBody: (task: Task) => <TaskStatusBadge status={task.status} />,
                        },
                        {
                            header: "Właściciel",
                            colMd: 2,
                            renderTdBody: (task: Task) => <>{task._owner?.name} {task._owner?.surname}</>,
                        },
                    ]}
                />
                <p className="tw-text-ps-text-secondary tw-text-ps-sm">
                    {"_manager" in contract && <>Koordynator(ka): {contract._manager?.name} {contract._manager?.surname}<br /></>}
                    {contract._lastUpdated && <>Aktualizacja: {ToolsDate.dateToDDmmmYYYYHHMM(contract._lastUpdated)}</>}
                </p>
            </Card.Body>
        </Card>
    );
}
