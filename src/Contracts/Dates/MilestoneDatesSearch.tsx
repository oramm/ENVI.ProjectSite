import React, { useEffect, useState } from "react";
import FilterableTable from "../../View/Resultsets/FilterableTable/FilterableTable";
import { MilestoneDateData, OtherContract, OurContract } from "../../../Typings/bussinesTypes";
import ToolsDate from "../../React/Tools/ToolsDate";
import { milestoneDatesRepository } from "./MilestoneDatesController";
import { MilestoneDateEditModalButton } from "./Modals/MilestoneDateButtons";
import { MilestoneDatesFilterBody } from "./MilestoneDatesFilterBody";
import { isOurContract } from "../../../Typings/typeGuards";
import { ContractStatusBadge, DaysLeftBadge, MilestoneStatusBadge } from "../../View/Resultsets/CommonComponents";
import { PartialEditTrigger } from "../../View/Modals/GeneralModalButtons";
import { ContractModalBodyStatus, MilestoneModalBodyStatus } from "./Modals/MilestoneDateBodiesPartial";
import { useRowActions } from "../../View/Resultsets/FilterableTable/FilterableTableContext";
import { Alert } from "../../View/ui";
import MainSetup from "../../React/MainSetupReact";

export default function MilestoneDatesSearch({ title }: { title: string }) {
    useEffect(() => {
        document.title = title;
    }, [title]);

    function renderRow(item: MilestoneDateData) {
        if (!item.id) return <>"⚠️ brak ID"</>;

        const _contract = item._milestone?._contract;
        const _milestone = item._milestone;
        const _admin = isOurContract(_contract) ? _contract?._admin : _contract?._ourContract?._admin;

        return (
            <div>
                {/* Nagłówek */}
                <div className="tw-mb-2">
                    <span>
                        [{_contract?.projectOurId}] {_contract?._ourIdOrNumber_Alias}
                    </span>{" "}
                    | <span className="tw-font-ps-bold">{_milestone?._type.name}</span> <span>{_milestone?.name || ""}</span>{" "}
                    {<MilestoneStatusCell item={item} />}
                </div>

                {/* Opis */}
                <div className="tw-mb-2">
                    <div className="tw-text-ps-text">{item._milestone?.description}</div>
                    <div className="tw-text-ps-text-secondary tw-text-ps-sm">{item.description}</div>
                </div>

                {/* Kontrakt i admin */}
                <div className="tw-mb-2 tw-text-ps-sm tw-text-ps-text-secondary">
                    <div>
                        Kontrakt:{" "}
                        <span className="tw-font-ps-semibold">
                            [{_contract?._type?.name}] {_contract?.name || "⚠️ Brak nazwy kontraktu"}
                        </span>{" "}
                        {<ContractStatusCell item={item} />}
                    </div>
                    <div>
                        Administrator:{" "}
                        <span className="tw-font-ps-semibold">
                            {_admin ? `${_admin.name} ${_admin.surname}` : "⚠️ brak administratora"}
                        </span>
                    </div>
                </div>

                {/* Daty */}
                <div className="tw-mb-2">
                    <span className="tw-font-ps-bold">Od:</span>{" "}
                    <span className="tw-text-ps-xl">{ToolsDate.dateISOToDMY(item.startDate)}</span>{" "}
                    <span className="tw-font-ps-bold">do:</span>{" "}
                    <span className="tw-text-ps-xl">{ToolsDate.dateISOToDMY(item.endDate)}</span>{" "}
                    <span>{renderDaysLeft(item)}</span>
                </div>

                {/* Ostatnia aktualizacja */}
                <div className="tw-text-ps-text-secondary tw-text-ps-sm">
                    Ostatnia aktualizacja: {ToolsDate.dateToDDmmmYYYYHHMM(item.lastUpdated)}
                </div>
            </div>
        );
    }

    function renderDaysLeft(item: MilestoneDateData) {
        if (
            !item._milestone?.status ||
            ![MainSetup.MilestoneStatus.IN_PROGRESS, MainSetup.MilestoneStatus.NOT_STARTED].includes(
                item._milestone.status
            )
        )
            return null;
        const daysLeft = ToolsDate.countDaysLeftTo(item.endDate);
        return <DaysLeftBadge daysLeft={daysLeft} />;
    }

    return (
        <FilterableTable<MilestoneDateData>
            id="milestone-dates"
            title={title}
            showTableHeader={false}
            FilterBodyComponent={MilestoneDatesFilterBody}
            tableStructure={[{ renderTdBody: renderRow }]}
            AddNewButtonComponents={[]}
            EditButtonComponent={MilestoneDateEditModalButton}
            isDeletable={true}
            repository={milestoneDatesRepository}
            selectedObjectRoute={"/milestonedate/"}
        />
    );
}

function ContractStatusCell({ item }: { item: MilestoneDateData }) {
    const { handleEditObject } = useRowActions<MilestoneDateData>();
    if (!item._milestone?._contract?.status) return <Alert variant="danger">Brak statusu</Alert>;
    return (
        <PartialEditTrigger
            modalProps={{
                initialData: item,
                modalTitle: `Edycja statusu kontraktu ${item._milestone?._contract?._ourIdOrNumber_Alias}`,
                repository: milestoneDatesRepository,
                ModalBodyComponent: ContractModalBodyStatus,
                onEdit: handleEditObject,
                fieldsToUpdate: ["status"],
                specialActionRoute: "milestoneDateContract",
                //makeValidationSchema: contractStatusValidationSchema,
            }}
        >
            <ContractStatusBadge status={item._milestone?._contract?.status || ""} />
        </PartialEditTrigger>
    );
}

function MilestoneStatusCell({ item }: { item: MilestoneDateData }) {
    const { handleEditObject } = useRowActions<MilestoneDateData>();
    return (
        <PartialEditTrigger
            modalProps={{
                initialData: item,
                modalTitle: `Edycja statusu kamienia milowego ${item._milestone?._FolderNumber_TypeName_Name}`,
                repository: milestoneDatesRepository,
                ModalBodyComponent: MilestoneModalBodyStatus,
                onEdit: handleEditObject,
                fieldsToUpdate: ["status"],
                specialActionRoute: "milestoneDateMilestone",
                //makeValidationSchema: contractStatusValidationSchema,
            }}
        >
            <MilestoneStatusBadge status={item._milestone?.status || ""} />
        </PartialEditTrigger>
    );
}
