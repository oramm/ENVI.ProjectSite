import React, { useEffect, useMemo, useState } from "react";
import { Form } from "react-bootstrap";
import { OtherContract, OurContract, PersonData, Task } from "../../../Typings/bussinesTypes";
import MainSetup from "../../React/MainSetupReact";
import { SpecificAddNewModalButtonProps } from "../../View/Modals/ModalsTypes";
import { EditModalHost } from "../../View/Modals/GeneralModalButtons";
import ScrumTreeStatus from "../ScrumTreeStatus";
import FilterableTable from "../../View/Resultsets/FilterableTable/FilterableTable";
import { SectionNode } from "../../View/Resultsets/FilterableTable/Section";
import { TaskEditModalButton } from "../../TasksGlobal/Modals/TasksGlobalModalButtons";
import { useScrumTreeData } from "../useScrumTreeData";
import { scrumTasksRepository } from "../ScrumboardController";
import { buildScrumTree } from "./buildScrumTree";
import ScrumTaskRow from "./ScrumTaskRow";

type Contract = OurContract | OtherContract;

interface Props {
    contract: Contract | undefined;
}

/** Prawy panel: drzewo wybranej umowy ENVI + kontraktów powiązanych, z filtrem osoby. */
export default function ContractTreePanel({ contract }: Props) {
    const query = useMemo(() => {
        if (!contract) return;
        const conditions: object[] = [{ contractId: contract.id, statusType: "active" }];
        if ("ourId" in contract) conditions.push({ ourIdRelated: contract.ourId, statusType: "active" });
        return conditions;
    }, [contract]);
    const tree = useScrumTreeData(query);
    const { rows: data, invalidate } = tree;
    const [ownerId, setOwnerId] = useState<number | undefined>(undefined);

    const employees = useMemo<PersonData[]>(() => MainSetup.personsEnviRepository?.items ?? [], []);

    useEffect(() => setOwnerId(undefined), [contract]);

    const sections: SectionNode<Task>[] = useMemo(
        () =>
            buildScrumTree(data ?? [], {
                ownerId,
                onlyInProgress: true,
                excludeBacklog: true,
            }),
        [data, ownerId]
    );

    // Selektor osoby renderowany w wierszu nagłówka FilterableTable (obok "Zadania" i przycisku zwiń)
    const PersonFilterControl = useMemo(() => {
        const Control: React.FC<SpecificAddNewModalButtonProps<Task>> = () => (
            <div className="d-flex align-items-center gap-2">
                <Form.Label className="mb-0 small text-muted">Filtruj zadania osoby:</Form.Label>
                <Form.Select
                    size="sm"
                    style={{ width: "auto" }}
                    value={ownerId ?? ""}
                    onChange={(e) => {
                        setOwnerId(e.target.value ? Number(e.target.value) : undefined);
                    }}
                >
                    <option value="">Wszyscy</option>
                    {employees.map((p) => (
                        <option key={p.id} value={p.id}>
                            {p.name} {p.surname}
                        </option>
                    ))}
                </Form.Select>
            </div>
        );
        return Control;
    }, [ownerId, employees]);

    if (!contract) {
        return (
            <div className="text-muted p-3">
                <h5>Wybierz umowę z listy po lewej</h5>
                <p>Zobaczysz kontrakt ENVI oraz powiązane kontrakty na roboty i dostawy.</p>
            </div>
        );
    }

    return (<EditModalHost>
        <ScrumTreeStatus tree={tree} sections={sections} />
        {data && <FilterableTable<Task>
            id={`scrumTasks_${contract.id}`}
            title="Zadania"
            showTableHeader={false}
            repository={scrumTasksRepository}
            AddNewButtonComponents={[PersonFilterControl]}
            EditButtonComponent={TaskEditModalButton}
            initialSections={sections}
            onInvalidateSections={invalidate}
            snapshotMode="criteria-only"
            tableStructure={[
                {
                    header: "Zadania",
                    renderTdBody: (task: Task, isActive?: boolean) => (
                        <ScrumTaskRow task={task} isActive={isActive} onChanged={() => void invalidate()} />
                    ),
                    colLg: 11,
                },
            ]}
        />}
    </EditModalHost>);
}
