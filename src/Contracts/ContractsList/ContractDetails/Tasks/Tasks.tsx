import React, { createContext, useContext, useEffect, useState } from "react";
import { Alert, Card } from "../../../../View/ui";
import { OurContract, Task } from "../../../../../Typings/bussinesTypes";
import ToolsDate from "../../../../React/Tools/ToolsDate";
import { SpinnerBootstrap, TaskStatusBadge } from "../../../../View/Resultsets/CommonComponents";
import FilterableTable from "../../../../View/Resultsets/FilterableTable/FilterableTable";
import { useContract } from "../../ContractContext";
import { tasksRepository } from "../../ContractsController";
import { TaskAddNewModalButton, TaskEditModalButton } from "./Modals/TaskModalButtons";
import { TasksFilterBody } from "./TasksFilterBody";

export default function Tasks() {
    const { contract, caseTypes, miletonesTypes, milestones, cases, tasks } = useContract();
    const [externalUpdate, setExternalUpdate] = useState(0);

    if (!contract?._lastUpdated) return <Alert variant="danger">Umowa nie ma daty aktualizacji</Alert>;

    useEffect(() => {
        setExternalUpdate((prevState) => prevState + 1);
    }, [contract, tasks]);

    function renderCoordinatorData() {
        if (!contract || "_manager" in contract) return <></>;
        const contractTyped = contract as OurContract;
        return <>Koordynator(ka): {`${contractTyped._manager?.name} ${contractTyped._manager?.surname}`}</>;
    }

    if (!contract) {
        return (
            <div>
                Ładuję dane... <SpinnerBootstrap />{" "}
            </div>
        );
    }

    return (
        <Card>
            <Card.Body>
                {tasks ? (
                    <FilterableTable<Task>
                        id="tasks"
                        snapshotScope={String(contract.id)}
                        title="Zadania" embedded
                        initialObjects={tasks}
                        repository={tasksRepository}
                        AddNewButtonComponents={[TaskAddNewModalButton]}
                        FilterBodyComponent={TasksFilterBody}
                        EditButtonComponent={TaskEditModalButton}
                        tableStructure={[
                            { header: "Nazwa", objectAttributeToShow: "name" },
                            { header: "Opis", objectAttributeToShow: "description" },
                            { header: "Termin", objectAttributeToShow: "deadline" },
                            {
                                header: "Status",
                                renderTdBody: (task: Task) => <TaskStatusBadge status={task.status} />,
                            },
                            {
                                header: "Właściciel",
                                renderTdBody: (task: Task) => <>{`${task._owner?.name} ${task._owner?.surname}`}</>,
                            },
                        ]}
                        externalUpdate={externalUpdate}
                    />
                ) : (
                    <>
                        "Ładowanie zadań..." <SpinnerBootstrap />
                    </>
                )}

                <p className="tekst-muted tw-text-ps-sm">
                    {renderCoordinatorData()}
                    <br />
                    Aktualizacja: {ToolsDate.dateToDDmmmYYYYHHMM(contract._lastUpdated)}
                </p>
            </Card.Body>
        </Card>
    );
}
