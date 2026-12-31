import React, { useEffect, useState } from "react";
import { GeneralAddNewModalButton, GeneralEditModalButton } from "../../../View/Modals/GeneralModalButtons";
import { GeneralModal } from "../../../View/Modals/GeneralModal";
import { SpecificAddNewModalButtonProps, SpecificEditModalButtonProps } from "../../../View/Modals/ModalsTypes";
import { ProjectSelectorModalBody } from "./LetterModalBody";
import { makeOtherLetterValidationSchema, ourLetterValidationSchema } from "./LetterValidationSchema";
import { IncomingLetterModalBody } from "./IncomingLetterModalBody";
import { OurLetterModalBody } from "./OurLetterModalBody";
import { IncomingLetterContract, Letter, OurLetterContract } from "../../../../Typings/bussinesTypes";
import { lettersRepository } from "../LettersController";
import { Spinner } from "../../../View/ui";
import { PdfIconButton, ReplyIconButton, SuccessToast } from "../../../View/Resultsets/CommonComponents";
import { RowActionMenuItemProps } from "../../../View/Resultsets/FilterableTable/FilterableTableTypes";

/** przycisk i modal edycji Letter */
export function LetterEditModalButton({
    modalProps: { onEdit, initialData },
    buttonProps,
}: SpecificEditModalButtonProps<OurLetterContract | IncomingLetterContract>) {
    useEffect(() => {}, [initialData]);

    return initialData.isOur ? (
        <OurLetterEditModalButton modalProps={{ onEdit, initialData }} buttonProps={buttonProps} />
    ) : (
        <IncomingLetterEditModalButton modalProps={{ onEdit, initialData }} buttonProps={buttonProps} />
    );
}

export function OurLetterEditModalButton({
    modalProps: { onEdit, initialData },
    buttonProps,
}: SpecificEditModalButtonProps<OurLetterContract | IncomingLetterContract>) {
    return (
        <GeneralEditModalButton<OurLetterContract | IncomingLetterContract>
            modalProps={{
                onEdit: onEdit,
                ModalBodyComponent: OurLetterModalBody,
                modalTitle: "Edycja pisma wychodzącego",
                repository: lettersRepository,
                initialData: initialData,
                makeValidationSchema: ourLetterValidationSchema,
                // panel "Nowa sprawa" (InlineCreateDrawer) działa też w edycji pisma
                enforceFocus: false,
            }}
            buttonProps={buttonProps}
        />
    );
}

export function OurLetterAddNewModalButton({
    modalProps: { onAddNew },
}: SpecificAddNewModalButtonProps<OurLetterContract | IncomingLetterContract>) {
    return (
        <GeneralAddNewModalButton<OurLetterContract | IncomingLetterContract>
            modalProps={{
                onAddNew: onAddNew,
                ModalBodyComponent: ProjectSelectorModalBody,
                additionalModalBodyProps: { SpecificLetterModalBody: OurLetterModalBody },
                modalTitle: "Rejestruj pismo wychodzące",
                repository: lettersRepository,
                makeValidationSchema: ourLetterValidationSchema,
                // host modala pisma musi puścić focus do panelu "Nowa sprawa" (InlineCreateDrawer)
                enforceFocus: false,
            }}
            buttonProps={{
                "data-pomoc": "letter-add",
                buttonCaption: "Pismo wychodzące",
                layout: "menu",
            }}
        />
    );
}

export function IncomingLetterEditModalButton({
    modalProps: { onEdit, initialData },
    buttonProps,
}: SpecificEditModalButtonProps<OurLetterContract | IncomingLetterContract>) {
    return (
        <GeneralEditModalButton<OurLetterContract | IncomingLetterContract>
            modalProps={{
                onEdit: onEdit,
                ModalBodyComponent: IncomingLetterModalBody,
                modalTitle: "Edycja pisma przychodzącego",
                repository: lettersRepository,
                initialData: initialData,
                makeValidationSchema: makeOtherLetterValidationSchema,
                // panel "Nowa sprawa" (InlineCreateDrawer) działa też w edycji pisma
                enforceFocus: false,
            }}
            buttonProps={buttonProps}
        />
    );
}

export function IncomingLetterAddNewModalButton({
    modalProps: { onAddNew },
}: SpecificAddNewModalButtonProps<OurLetterContract | IncomingLetterContract>) {
    return (
        <GeneralAddNewModalButton<OurLetterContract | IncomingLetterContract>
            modalProps={{
                onAddNew: onAddNew,
                ModalBodyComponent: ProjectSelectorModalBody,
                additionalModalBodyProps: { SpecificLetterModalBody: IncomingLetterModalBody }, // additional props for ProjectSelectorModalBody
                modalTitle: "Nowe pismo przychodzące",
                repository: lettersRepository,
                makeValidationSchema: makeOtherLetterValidationSchema,
                // host modala pisma musi puścić focus do panelu "Nowa sprawa" (InlineCreateDrawer)
                enforceFocus: false,
            }}
            buttonProps={{
                buttonCaption: "Pismo przychodzące",
                layout: "menu",
            }}
        />
    );
}

/** ikona "Odpowiedz" (jak w kliencie pocztowym) w menu akcji wiersza — dla obu kierunków.
 * Odpowiedź jest zawsze pismem w kierunku przeciwnym do źródłowego:
 *   - na pismo przychodzące → rejestracja pisma wychodzącego (nasza odpowiedź, z szablonem),
 *   - na pismo wychodzące   → rejestracja pisma przychodzącego (odpowiedź kontrahenta, z plikiem).
 * Pola wypełniane na podstawie pisma źródłowego: projekt, sprawy (→ kontrakt),
 * podmiot (odbiorca ↔ nadawca) oraz relatedLetterNumber (powiązanie ze źródłem). */
export function RespondToLetterButton({
    dataObject,
    layout = "menu",
    onAdded,
    trigger,
}: Pick<RowActionMenuItemProps<OurLetterContract | IncomingLetterContract>, "dataObject"> & Partial<Pick<RowActionMenuItemProps, "layout">> & {
    /** Własny przycisk zamiast ikony z menu. */
    trigger?: (open: () => void) => React.ReactNode;
    onAdded: (letter: OurLetterContract | IncomingLetterContract) => void;
}) {
    const [showForm, setShowForm] = useState(false);

    // odpowiadamy pismem w kierunku przeciwnym do źródłowego
    const replyIsOur = !dataObject.isOur;

    // stabilna referencja: useEffect-y w LetterModalBody/OurLetterModalBody robią reset(initialData),
    // więc nowy obiekt przy każdym renderze czyściłby formularz w trakcie wypełniania
    const replyInitialData = React.useMemo(
        () =>
            ({
                _project: dataObject._project,
                _cases: dataObject._cases,
                _entitiesMain: dataObject._entitiesMain,
                description: dataObject.description
                    ? `Odpowiedź na: ${dataObject.description}`.slice(0, 300)
                    : "",
                relatedLetterNumber: dataObject.number ? String(dataObject.number) : "",
                isOur: replyIsOur,
            } as Partial<OurLetterContract | IncomingLetterContract> as OurLetterContract),
        [dataObject, replyIsOur]
    );

    // bez _cases nie da się wywieść kontraktu (ContractSelector readOnly w trybie add) — formularz byłby nie do zapisania
    if (!dataObject._cases?.length) return null;

    return (
        <>
            {trigger ? trigger(() => setShowForm(true)) : <ReplyIconButton layout={layout} onClick={() => setShowForm(true)} />}
            <GeneralModal<OurLetterContract | IncomingLetterContract>
                show={showForm}
                onClose={() => setShowForm(false)}
                isEditing={false}
                title={`Odpowiedź na pismo ${dataObject.number ?? ""}`}
                subtitle={dataObject.description ? `Dotyczy: ${dataObject.description}` : undefined}
                repository={lettersRepository}
                onAddNew={onAdded}
                ModalBodyComponent={replyIsOur ? OurLetterModalBody : IncomingLetterModalBody}
                makeValidationSchema={replyIsOur ? ourLetterValidationSchema : makeOtherLetterValidationSchema}
                modalBodyProps={{
                    isEditing: false,
                    initialData: replyInitialData,
                }}
                // host modala pisma musi puścić focus do panelu "Nowa sprawa" (InlineCreateDrawer)
                enforceFocus={false}
            />
        </>
    );
}

/** Eksport pisma do PDF — pozycja menu akcji wiersza; tylko dla pism naszych. */
export function ExportOurLetterContractToPDFButton({
    dataObject,
    layout,
    onExported,
}: RowActionMenuItemProps<OurLetterContract | IncomingLetterContract> & { onExported?: () => void }) {
    return <ExportOurLetterToPDFAction dataObject={dataObject} layout={layout} repository={lettersRepository} onExported={onExported} />;
}

/**
 * Wspólna akcja „PDF” dla rejestru pism kontraktowych i ofertowych: ta sama trasa serwera
 * (`exportOurLetterToPDF`), różni się tylko repozytorium, przez które idzie żądanie.
 */
export function ExportOurLetterToPDFAction({
    dataObject,
    layout,
    repository,
    onExported,
}: {
    dataObject: Letter & { isOur: boolean };
    layout: RowActionMenuItemProps["layout"];
    repository: { fetch: (actionRoute: string, item?: any) => Promise<unknown> };
    onExported?: () => void;
}) {
    const [requestPending, setRequestPending] = useState(false);
    const [showSuccessToast, setShowSuccessToast] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    if (!dataObject.isOur) return null;

    async function handleClick() {
        try {
            setRequestPending(true);
            await repository.fetch("exportOurLetterToPDF", dataObject);
            setRequestPending(false);
            setShowSuccessToast(true);
            onExported?.();
        } catch (error) {
            setRequestPending(false);
            if (error instanceof Error) setErrorMessage(error.message);
        }
    }

    return (
        <>
            {requestPending ? (
                <Spinner as="span" animation="border" size="sm" role="status" aria-hidden="true" />
            ) : (
                <PdfIconButton layout={layout} onClick={handleClick} />
            )}
            <SuccessToast
                message="Eksport do PDF zakończył się powodzeniem!"
                show={showSuccessToast}
                onClose={() => setShowSuccessToast(false)}
            />
            <SuccessToast
                header="Błąd eksportu do PDF"
                message={errorMessage ?? ""}
                bg="danger"
                show={!!errorMessage}
                onClose={() => setErrorMessage(null)}
            />
        </>
    );
}
