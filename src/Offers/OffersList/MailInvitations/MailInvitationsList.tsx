import React from "react";
import FilterableTable from "../../../View/Resultsets/FilterableTable/FilterableTable";
import { OfferInvitationMailToProcessData } from "../../../../Typings/bussinesTypes";
import { mailInvitationsRepository } from "../OffersController";
import { AddOurOfferFromMailButton, SetAsGoodToOfferButton } from "./Modals/MailsModalButtons";
import { OfferInvitationMailStatusBadge, OfferStatusBadge } from "../../../View/Resultsets/CommonComponents";
import { PartialEditTrigger } from "../../../View/Modals/GeneralModalButtons";
import { Alert } from "../../../View/ui";
import { useRowActions } from "../../../View/Resultsets/FilterableTable/FilterableTableContext";
import { MailModalBodyStatus } from "./Modals/MailModalBodiesPartial";
import { makeMailStatusValidationSchema } from "./Modals/MailValidationSchema";
import { MailInvitationsFilterBody } from "./MailInvitationsFilterBody";
import ToolsDate from "../../../React/Tools/ToolsDate";

export default function MailInvitationsList() {
    function renderRowContent(dataItem: OfferInvitationMailToProcessData, isActive: boolean = false) {
        return (
            <>
                <div>
                    Od: <strong>{dataItem.from}</strong>, Do <strong>{dataItem.to}</strong> Otrzymano:{" "}
                    {ToolsDate.dateToDDmmmYYYYHHMM(dataItem.date)} {<StatusCell dataItem={dataItem} />}
                </div>
                <div className="tw-mb-1">Temat: {dataItem.subject}</div>
                {isActive && (
                    <>
                        <div
                            style={{
                                marginLeft: "10px",
                                padding: "10px",
                                borderLeft: "solid 2pt rgb(241 146 146)",
                                backgroundColor: "#ebf5f0",
                                wordWrap: "break-word", // Łamanie długich słów
                                whiteSpace: "pre-wrap", // Obsługa nowych linii w tekście
                            }}
                        >
                            <p>Pierwsze 500 znaków maila:</p>
                            <div dangerouslySetInnerHTML={{ __html: dataItem.body?.substring(0, 300) + "..." }}></div>
                        </div>
                        <div className="tw-mt-2 tw-mb-2">{renderMenu()}</div>
                    </>
                )}
            </>
        );
    }

    function renderMenu() {
        return <AddOurOfferFromMailButton onError={() => {}} />;
    }

    return (
        <>
            <FilterableTable<OfferInvitationMailToProcessData>
                id="mailInvitations"
                tableStructure={[{ header: undefined, renderTdBody: renderRowContent }]}
                AddNewButtonComponents={[]}
                isDeletable={true}
                repository={mailInvitationsRepository}
                FilterBodyComponent={MailInvitationsFilterBody}
            />
        </>
    );
}

function StatusCell({ dataItem }: { dataItem: OfferInvitationMailToProcessData }) {
    const { handleEditObject } = useRowActions<OfferInvitationMailToProcessData>();
    if (!dataItem.status) return <Alert variant="danger">Brak statusu</Alert>;

    return (
        <PartialEditTrigger
            modalProps={{
                initialData: dataItem,
                modalTitle: "Edycja statusu",
                repository: mailInvitationsRepository,
                ModalBodyComponent: MailModalBodyStatus,
                onEdit: handleEditObject,
                fieldsToUpdate: ["status"],
                makeValidationSchema: makeMailStatusValidationSchema,
            }}
        >
            <OfferInvitationMailStatusBadge status={dataItem.status} />
        </PartialEditTrigger>
    );
}
