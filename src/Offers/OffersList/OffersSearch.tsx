import React, { useEffect, useState } from "react";
import FilterableTable from "../../View/Resultsets/FilterableTable/FilterableTable";
import { offersRepository } from "./OffersController";
import { OffersFilterBody } from "./OfferFilterBody";
import {
    OfferEditModalButton,
    ExternalOfferAddNewModalButton,
    OurOfferAddNewModalButton,
    ExportOurOfferToPDFButton,
} from "./Modals/OfferModalButtons";
import { ExternalOffer, OurOffer } from "../../../Typings/bussinesTypes";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFileLines, faHome, faReply } from "@fortawesome/free-solid-svg-icons";
import { DaysLeftBadge, OfferBondStatusBadge, OfferStatusBadge } from "../../View/Resultsets/CommonComponents";
import { Alert, Card } from "../../View/ui";
import {
    OfferBondAddNewModalButton,
    OfferBondDeleteModalButton,
    OfferBondEditModalButton,
} from "./OfferBonds/Modals/OfferBondModalButtons";
import Tools from "../../React/Tools/Tools";
import { PartialEditTrigger } from "../../View/Modals/GeneralModalButtons";
import { OfferModalBodyStatus } from "./Modals/OfferModalBodiesPartial";
import { makeOfferStatusValidationSchema } from "./Modals/OfferValidationSchema";
import { useRowActions } from "../../View/Resultsets/FilterableTable/FilterableTableContext";
import ToolsDate from "../../React/Tools/ToolsDate";
import MainSetup from "../../React/MainSetupReact";
import { SendAnotherOfferModalButton, SendOfferModalButton } from "./Modals/SendOffer/SendOfferModalButtons";
import { OfferTenderLink } from "./OfferCommonComponents";
import { SignOfferFilesButton, UploadSignedOfferFileButton } from "../Signing/OfferSigningRowActions";

export default function OffersSearch({ title }: { title?: string }) {
    function renderEntityData(offer: OurOffer | ExternalOffer) {
        return (
            <>
                <div>{offer.employerName}</div>
            </>
        );
    }
    function hasInvitationMailId(offer: OurOffer | ExternalOffer) {
        return (offer as OurOffer).invitationMailId ? true : false;
    }

    function renderIcons(offer: OurOffer | ExternalOffer) {
        const offerTypeIcon = offer.isOur ? faHome : faFileLines;
        return (
            <>
                <FontAwesomeIcon icon={offerTypeIcon} size="sm" />
                {hasInvitationMailId(offer) && <FontAwesomeIcon icon={faReply} size="sm" />}
            </>
        );
    }

    function renderRowContent(offer: OurOffer | ExternalOffer, isActive: boolean = false) {
        if (!offer.submissionDeadline) throw new Error("Brak terminu składania oferty");
        return (
            <>
                <div className="tw-flex tw-items-center tw-gap-1 tw-mb-2">
                    {renderIcons(offer)}
                    <h5 className="tw-mb-0">
                        {offer._type.name} {offer._city.name} | <OfferTenderLink offer={offer} />{" "}
                        <small>{<StatusCell offer={offer} />}</small>
                    </h5>
                </div>
                {renderEntityData(offer)}
                <div className="tw-mb-2"></div>
                <div className="tw-mb-2">
                    <span className="tw-text-ps-text-secondary">Termin składania:</span>{" "}
                    <span className="tw-font-ps-bold">{offer.submissionDeadline}</span>
                    <span> {renderDaysLeft(offer)}</span>
                    <span className="ml-3"> Forma wysyłki:</span> <span className="tw-font-ps-bold">{offer.form}</span>
                </div>
                <div className="tw-text-ps-text-secondary" style={{ whiteSpace: "pre-line" }}>
                    <p>{offer.description}</p>
                    <p>{offer.comment}</p>
                </div>
                {renderSendOfferModalButton(offer, isActive)}{" "}
                <ExportToPDFButtonWithError offer={offer} isActive={isActive} />
                {renderOfferBond(offer, isActive)}
                {renderLastEvent(offer)}
            </>
        );
    }

    function renderSendOfferModalButton(offer: OurOffer, isActive: boolean) {
        if (!offer.isOur || !isActive) return null;
        if (offer.form !== "Email") return null;
        if (offer._lastEvent?.versionNumber)
            return <SendAnotherOfferModalButton modalProps={{ onEdit: () => {}, initialData: offer }} />;
        return <SendOfferModalButton modalProps={{ onEdit: () => {}, initialData: offer }} />;
    }

    function renderLastEvent(offer: OurOffer | ExternalOffer) {
        if (!offer._lastEvent) return null;
        const _recipients = offer._lastEvent._recipients?.map((r) => r._nameSurnameEmail).join(", ") || "";
        const fileNames = offer._lastEvent._gdFilesBasicData?.map((f) => f.name).join(", ") || "";
        const offerVersion = offer._lastEvent.versionNumber ? ` | wersja: ${offer._lastEvent.versionNumber}` : "";
        return (
            <div className="tw-text-ps-text-secondary">
                <span className="tw-font-ps-bold">{offer._lastEvent.eventType}</span>{" "}
                {ToolsDate.dateToDDmmmYYYYHHMM(offer._lastEvent._lastUpdated!)} przez {offer._lastEvent._editor.name}{" "}
                {offer._lastEvent._editor.surname} {_recipients ? `do: ${_recipients}` : ""}{" "}
                {fileNames ? ` | wysłane pliki: ${fileNames}` : ""} {offerVersion}
                {offer.isOur && !(offer as OurOffer).invitationMailId && (
                    <>
                        <span> | </span>
                        <span className="tw-text-ps-info-fg"> Utworzono na podstawie maila</span>
                    </>
                )}
            </div>
        );
    }

    function renderDaysLeft(offer: OurOffer | ExternalOffer) {
        if (!offer.submissionDeadline) return null;
        if (!offer.status) return null;
        if (![MainSetup.OfferStatus.DECISION_PENDING, MainSetup.OfferStatus.TO_DO].includes(offer.status)) return null;
        const daysLeft = ToolsDate.countDaysLeftTo(offer.submissionDeadline);
        return <DaysLeftBadge daysLeft={daysLeft} />;
    }

    function renderOfferBond(offer: ExternalOffer, isActive: boolean) {
        if (offer.isOur) return null;
        if (!offer._offerBond)
            return (
                isActive && (
                    <OfferBondAddNewModalButton
                        modalProps={{
                            repository: offersRepository,
                            onEdit: () => {},
                            initialData: offer,
                            contextData: offer,
                        }}
                    />
                )
            );
        return (
            <Card className="tw-mt-2 tw-mb-2" style={{ whiteSpace: "pre-line" }}>
                <Card.Body>
                    <div className="ui-card-title tw-text-ps-md tw-font-ps-semibold">
                        Wadium {Tools.formatNumber(offer._offerBond.value)} {offer._city.name}
                        <small>
                            <OfferBondStatusBadge status={offer._offerBond.status} />
                        </small>
                    </div>
                    <Card.Text as="div">
                        {offer._offerBond.form}{" "}
                        {offer._offerBond.form === "Gwarancja" && <>ważna do: {offer._offerBond.expiryDate}</>}
                        <div>{offer._offerBond.paymentData}</div>
                        <div>{offer._offerBond.comment}</div>
                    </Card.Text>
                    {isActive && renderOfferBondMenu(offer)}
                </Card.Body>
            </Card>
        );
    }

    function renderOfferBondMenu(offer: ExternalOffer) {
        return (
            <div>
                <OfferBondEditModalButton
                    modalProps={{
                        repository: offersRepository,
                        onEdit: () => {},
                        initialData: offer,
                        contextData: offer,
                    }}
                    buttonProps={{ layout: "horizontal" }}
                />{" "}
                <OfferBondDeleteModalButton
                    modalProps={{
                        repository: offersRepository,
                        onEdit: () => {},
                        initialData: offer,
                        contextData: offer,
                    }}
                    buttonProps={{ layout: "horizontal" }}
                />
            </div>
        );
    }

    return (
        <FilterableTable<OurOffer | ExternalOffer>
            id="Offers"
            title={title}
            FilterBodyComponent={OffersFilterBody}
            tableStructure={[{ header: undefined, renderTdBody: renderRowContent }]}
            AddNewButtonComponents={[OurOfferAddNewModalButton, ExternalOfferAddNewModalButton]}
            EditButtonComponent={OfferEditModalButton}
            RowActionMenuComponents={[SignOfferFilesButton, UploadSignedOfferFileButton]}
            isDeletable={true}
            repository={offersRepository}
            selectedObjectRoute={"/offer/"}
        />
    );
}

function StatusCell({ offer }: { offer: OurOffer | ExternalOffer }) {
    const { handleEditObject } = useRowActions<OurOffer | ExternalOffer>();
    if (!offer.status) return <Alert variant="danger">Brak statusu</Alert>;

    return (
        <PartialEditTrigger
            modalProps={{
                initialData: offer,
                modalTitle: "Edycja statusu",
                repository: offersRepository,
                ModalBodyComponent: OfferModalBodyStatus,
                onEdit: handleEditObject,
                fieldsToUpdate: ["status"],
                makeValidationSchema: makeOfferStatusValidationSchema,
            }}
        >
            <OfferStatusBadge status={offer.status} />
        </PartialEditTrigger>
    );
}

function ExportToPDFButtonWithError({ offer, isActive }: { offer: OurOffer; isActive: boolean }) {
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        if (error) {
            console.log("Error zaktualizowany:", error.message);
        }
    }, [error]);

    if (!offer.isOur || !isActive) return null;

    return (
        <>
            <ExportOurOfferToPDFButton onError={(error) => setError(error)} ourOffer={offer} />
            {error && (
                <Alert dismissible variant="danger" className="tw-mt-2" onClose={() => setError(null)}>
                    {error.message}
                </Alert>
            )}
        </>
    );
}
