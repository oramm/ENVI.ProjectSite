import React from "react";
import { MilestoneDateData } from "../../../../../Typings/bussinesTypes";
import { ContractStatusBadge, DaysLeftBadge, MilestoneStatusBadge } from "../../../../View/Resultsets/CommonComponents";
import ToolsDate from "../../../Tools/ToolsDate";
import MainSetup from "../../../MainSetupReact";
import { isOurContract } from "../../../../../Typings/typeGuards";
import { PartialEditTrigger } from "../../../../View/Modals/GeneralModalButtons";
import { useDashboardCardContext } from "../../../../View/Resultsets/DashboardCard/DashboardCardContext";
import { milestoneDatesRepository } from "../../MainWindowController";
import { Alert } from "../../../../View/ui";
import {
    ContractModalBodyStatus,
    MilestoneModalBodyStatus,
} from "../../../../Contracts/Dates/Modals/MilestoneDateBodiesPartial";

interface MilestoneDateItemProps {
    object: MilestoneDateData;
    onClick?: () => void;
}

export default function MilestoneDateItem({ object: item, onClick }: MilestoneDateItemProps) {
    if (!item.id) return <>⚠️ brak ID</>;

    const _contract = item._milestone?._contract;
    const _milestone = item._milestone;
    let contractLabel = `${_contract?._ourIdOrNumber_Alias} ` || " ";

    if (isOurContract(_contract)) contractLabel += _contract?._type?.name;
    function renderDaysLeft() {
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
    function renderContractStatus(item: MilestoneDateData) {
        if (!item._milestone?._contract?.status) return <Alert variant="danger">Brak statusu</Alert>;
        const { handleEditObject } = useDashboardCardContext<MilestoneDateData>();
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
    function renderMilestoneStatus(item: MilestoneDateData) {
        const { handleEditObject } = useDashboardCardContext<MilestoneDateData>();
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
    return (
        <div onClick={onClick} className="tw-p-2 tw-border-0 tw-border-b-ps tw-border-solid tw-border-ps-border tw-w-full">
            {/* Kontrakt */}
            <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2 tw-mb-2">
                <span className="tw-font-ps-semibold">{contractLabel}</span>
                {renderContractStatus(item)}
            </div>

            {/* Kamień milowy */}
            <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2 tw-mb-2">
                <span className="tw-text-ps-sm tw-text-ps-text-secondary">Kamień:</span>
                <span className="tw-font-ps-bold">{_milestone?._type.name}</span>
                {_milestone?.name && <span className="tw-text-ps-text-secondary">({_milestone.name})</span>}
                {renderMilestoneStatus(item)}
            </div>

            {/* Daty */}
            <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-x-4 tw-gap-y-1 tw-whitespace-nowrap">
                <div className="tw-flex tw-items-center tw-gap-1">
                    <span className="tw-text-ps-sm tw-text-ps-text-secondary">Od:</span>
                    <span className="ui-badge ui-tone-light">{ToolsDate.dateISOToDMY(item.startDate)}</span>
                </div>
                <div className="tw-flex tw-items-center tw-gap-1">
                    <span className="tw-text-ps-sm tw-text-ps-text-secondary">do:</span>
                    <span className="ui-badge ui-tone-light">{ToolsDate.dateISOToDMY(item.endDate)}</span>
                </div>
                {renderDaysLeft()}
            </div>
        </div>
    );
}
