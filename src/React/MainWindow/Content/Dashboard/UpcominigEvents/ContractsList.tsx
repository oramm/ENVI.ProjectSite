import React, { useEffect, useState } from "react";
import { Alert, Card } from "react-bootstrap";
import { OurContract, OtherContract, SystemRoleName, Contract } from "../../../../../../Typings/bussinesTypes";
import {
    ContractModalBodyDates,
    ContractModalBodyName,
    ContractModalBodyStatus,
} from "../../../../../Contracts/ContractsList/Modals/ContractModalBodiesPartial";
import {
    contractDatesValidationSchema,
    contractNameValidationSchema,
    contractStatusValidationSchema,
} from "../../../../../Contracts/ContractsList/Modals/ContractValidationSchema";
import { PartialEditTrigger } from "../../../../../View/Modals/GeneralModalButtons";
import { ContractStatusBadge, DaysLeftBadge, MyTooltip } from "../../../../../View/Resultsets/CommonComponents";
import FilterableTable from "../../../../../View/Resultsets/FilterableTable/FilterableTable";
import MainSetup from "../../../../MainSetupReact";
import Tools from "../../../../Tools/Tools";
import ToolsDate from "../../../../Tools/ToolsDate";
import { contractsRepository } from "../../../MainWindowController";
import { SectionNode } from "../../../../../View/Resultsets/FilterableTable/Section";
import { RowStructure } from "../../../../../View/Resultsets/FilterableTable/FilterableTableTypes";
import { useFilterableTableContext } from "../../../../../View/Resultsets/FilterableTable/FilterableTableContext";

export default function ContractsList() {
    const [contracts, setContracts] = useState<(OurContract | OtherContract)[]>([]);
    const [ourContracts, setOurContracts] = useState<OurContract[]>([]);
    const [otherContracts, setOtherContracts] = useState<OtherContract[]>([]);

    const [externalUpdate, setExternalUpdate] = useState(0);
    const [dataLoaded, setDataLoaded] = useState(false);

    useEffect(() => {
        let active = true;
        async function fetchData() {
            setDataLoaded(false);
            const endDateTo = ToolsDate.addDays(new Date(), 30);
            const contracts = (await contractsRepository.loadItemsFromServerPOST([
                {
                    statuses: [MainSetup.ContractStatuses.IN_PROGRESS, MainSetup.ContractStatuses.NOT_STARTED],
                    endDateTo: endDateTo.toISOString().slice(0, 10),
                    getRemainingValue: true,
                    _admin: filterByCurrentUser() ? MainSetup.getCurrentUserAsPerson() : undefined,
                },
            ], undefined, { current: () => active })) as (OurContract | OtherContract)[];
            if (!active) return;
            setContracts(contracts);
            setOurContracts(contracts.filter((c) => c._type.isOur) as OurContract[]);
            setOtherContracts(contracts.filter((c) => !c._type.isOur) as OtherContract[]);
            setExternalUpdate((prevState) => prevState + 1);
            setDataLoaded(true);
        }

        fetchData();
        return () => { active = false; };
    }, []);
    /**
     * Filtrowanie będzie tylko dla użytkowników z uprawnieniami poniżej ENVI_MANAGER i ADMIN
     */
    function filterByCurrentUser() {
        const privilegedRoles = [MainSetup.SystemRoles.ADMIN.systemName, MainSetup.SystemRoles.ENVI_MANAGER.systemName];
        return !privilegedRoles.includes(MainSetup.currentUser.systemRoleName);
    }

    function renderName(contract: OurContract | OtherContract) {
        const { handleEditObject } = useFilterableTableContext<OurContract | OtherContract>();

        return (
            <>
                <PartialEditTrigger
                    modalProps={{
                        initialData: contract,
                        modalTitle: "Edycja nazwy",
                        repository: contractsRepository,
                        ModalBodyComponent: ContractModalBodyName,
                        onEdit: handleEditObject,
                        fieldsToUpdate: ["name"],
                        makeValidationSchema: contractNameValidationSchema,
                    }}
                >
                    <>{contract.name}</>
                </PartialEditTrigger>{" "}
                <PartialEditTrigger
                    modalProps={{
                        initialData: contract,
                        modalTitle: "Edycja statusu",
                        repository: contractsRepository,
                        ModalBodyComponent: ContractModalBodyStatus,
                        onEdit: handleEditObject,
                        fieldsToUpdate: ["status"],
                        makeValidationSchema: contractStatusValidationSchema,
                    }}
                >
                    <ContractStatusBadge status={contract.status} />
                </PartialEditTrigger>
            </>
        );
    }

    function renderEndDate(contract: OurContract | OtherContract) {
        const { handleEditObject } = useFilterableTableContext<OurContract | OtherContract>();
        const { endDate } = contract;
        if (!endDate) return <Alert variant="danger">Brak daty zakończenia</Alert>;
        const daysLeft = ToolsDate.countDaysLeftTo(endDate);

        return (
            <>
                <div>
                    <DateEditTrigger contract={contract} date={endDate} onEdit={handleEditObject} />
                </div>
                <div>
                    <DaysLeftBadge daysLeft={daysLeft} />
                </div>
            </>
        );
    }

    function renderStartDate(contract: OurContract | OtherContract) {
        const { handleEditObject } = useFilterableTableContext<OurContract | OtherContract>();
        const { startDate } = contract;
        if (!startDate) return <Alert variant="danger">Brak daty rozpoczęcia</Alert>;
        return (
            <div>
                <DateEditTrigger contract={contract} date={startDate} onEdit={handleEditObject} />
            </div>
        );
    }

    function renderRemainingValue(contract: OurContract | OtherContract) {
        const ourId = "ourId" in contract ? contract.ourId : "";
        if (!ourId || !contract._remainingNotIssuedValue || !contract._remainingNotScheduledValue) return <></>;
        const formatedNotScheduledValue = Tools.formatNumber((contract._remainingNotScheduledValue as number) || 0, 0);
        const formatedNotIssuedValue = Tools.formatNumber((contract._remainingNotIssuedValue as number) || 0, 0);
        return (
            <>
                <MyTooltip content="Różnica pomiędzy wartością wysłanych faktur a wartością umowy" placement="right">
                    <div className="text-end text-success">{formatedNotIssuedValue}</div>
                </MyTooltip>
                <MyTooltip
                    content="Różnica pomiędzy wartością wszystkich  faktur w witrynie a wartością umowy"
                    placement="right"
                >
                    <div className="text-end text-danger">{formatedNotScheduledValue}</div>
                </MyTooltip>
            </>
        );
    }

    function renderContractData(contract: OurContract | OtherContract) {
        return (
            <>
                <div>
                    {contract._project.ourId} | <strong>{"ourId" in contract ? `${contract.ourId} | ` : ""}</strong>
                    {contract.number}
                </div>
                <div>{renderName(contract)}</div>
            </>
        );
    }

    function makeTablestructure() {
        const tableStructure: RowStructure<OurContract | OtherContract>[] = [
            {
                header: "Kontrakt",
                renderTdBody: (contract: OurContract | OtherContract) => renderContractData(contract),
            },
            {
                header: "Rozpoczęcie",
                renderTdBody: (contract: OurContract | OtherContract) => renderStartDate(contract),
                colMd: 2,
            },
            {
                header: "Zakończenie",
                renderTdBody: (contract: OurContract | OtherContract) => renderEndDate(contract),
                colMd: 2,
            },
        ];

        const allowedRoles = [MainSetup.SystemRoles.ADMIN.systemName, MainSetup.SystemRoles.ENVI_MANAGER.systemName];

        if (MainSetup.isRoleAllowed(allowedRoles)) {
            tableStructure.push({
                header: "Do rozliczenia",
                renderTdBody: (contract) => renderRemainingValue(contract),
                colMd: 2,
            });
        }
        return tableStructure;
    }

    return (
        <Card>
            <Card.Body>
                <Card.Title>Kończące się Kontrakty</Card.Title>
                {dataLoaded && <FilterableTable<OurContract | OtherContract>
                    id="contracts"
                    snapshotScope="dashboard"
                    title={""}
                    initialSections={buildTree(ourContracts, otherContracts)}
                    tableStructure={makeTablestructure()}
                    isDeletable={false}
                    repository={contractsRepository}
                    selectedObjectRoute={"/contract/"}
                    externalUpdate={externalUpdate}
                />}
            </Card.Body>
        </Card>
    );
}

type DateEditTriggerProps = {
    date: string;
    contract: OurContract | OtherContract;
    onEdit: (contract: OurContract | OtherContract) => void;
};

function DateEditTrigger({ date, contract, onEdit }: DateEditTriggerProps) {
    return (
        <PartialEditTrigger
            modalProps={{
                initialData: contract,
                modalTitle: "Edycja dat",
                repository: contractsRepository,
                ModalBodyComponent: ContractModalBodyDates,
                onEdit: onEdit,
                fieldsToUpdate: ["startDate", "endDate", "guaranteeEndDate"],
                makeValidationSchema: contractDatesValidationSchema,
            }}
        >
            {<>{date ? ToolsDate.dateYMDtoDMY(date) : "Jeszcze nie ustalono"}</>}
        </PartialEditTrigger>
    );
}

function buildTree(
    ourContracts: OurContract[],
    otherContracts: OtherContract[]
): SectionNode<OurContract | OtherContract>[] {
    const contractGroupNodes: SectionNode<OurContract | OtherContract>[] = [
        {
            id: "contractGroupOur",
            isInAccordion: true,
            level: 1,
            type: "contractGroup",
            childrenNodesType: "contract",
            repository: contractsRepository,
            dataItem: { id: 1 },
            title: <>Kontrakty ENVI</>,
            children: [],
            leaves: [...ourContracts] as (OurContract | OtherContract)[],
            isDeletable: false,
        },
        {
            id: "contractGroupOther",
            isInAccordion: true,
            level: 1,
            type: "contractGroup",
            childrenNodesType: "contract",
            repository: contractsRepository,
            dataItem: { id: 2 },
            title: <>Pozostałe kontrakty</>,
            children: [],
            leaves: [...otherContracts] as (OurContract | OtherContract)[],
            isDeletable: false,
        },
    ];

    return contractGroupNodes;
}
