import React, { useState } from "react";
import { Button, Dropdown } from "react-bootstrap";
import { RepositoryDataItem } from "../../../Typings/bussinesTypes";
import ConfirmModal from "./ConfirmModal";
import { GeneralModal } from "./GeneralModal";
import {
    GeneralAddNewModalButtonProps,
    GeneralCopyModalButtonProps,
    GeneralDeleteModalButtonProps,
    GeneralEditModalButtonProps,
    GeneralModalButtonButtonProps,
} from "./ModalsTypes";
import { DeleteIconButton, EditIconButton, CopyIconButton } from "../Resultsets/CommonComponents";
import { psButtonClass } from "../psAppearance";

type SetEditModal = React.Dispatch<React.SetStateAction<React.ReactElement | undefined>>;
const EditHost = React.createContext<SetEditModal | undefined>(undefined);

/** Formularze z editVersion pozostają otwarte także po usunięciu wiersza z wyniku. */
export function EditModalHost({ children }: React.PropsWithChildren) {
    const [modal, setModal] = useState<React.ReactElement>();
    return <EditHost.Provider value={setModal}>{children}{modal}</EditHost.Provider>;
}

/**
 *
 * @param modalProps - właściwości modalu
 * - onEdit - funkcja z obiektu nadrzędnego wywoływana po edycji elementu
 * - specialActionRoute - ścieżka do specjalnej akcji (np. wysłania maila)
 * - ModalBodyComponent - komponent wyświetlany w modalu
 * - additionalModalBodyProps - dodatkowe właściwości przekazywane do komponentu wyświetlanego w modalu
 * - modalTitle - tytuł modalu
 * - initialData - dane początkowe
 * - repository - repozytorium
 * - makeValidationSchema - funkcja tworząca schemat walidacji
 * - fieldsToUpdate - pola do aktualizacji
 * - shouldRetrieveDataBeforeEdit - czy powinno być pobrane dane przed edycją
 * @param buttonProps - właściwości przycisku
 */
export function GeneralEditModalButton<DataItemType extends RepositoryDataItem = RepositoryDataItem>({
    buttonProps,
    show,
    onClose,
    modalProps: {
        onEdit,
        beforeSubmit,
        editVersion,
        specialActionRoute,
        specialRetrieveActionRoute,
        ModalBodyComponent,
        additionalModalBodyProps,
        modalTitle,
        modalSubtitle,
        headerBadge,
        initialData,
        repository,
        makeValidationSchema,
        fieldsToUpdate,
        dirtyEdit,
        shouldRetrieveDataBeforeEdit,
        contextData,
        size,
        enforceFocus,
    },
}: GeneralEditModalButtonProps<DataItemType>) {
    const [showForm, setShowForm] = useState(false);
    type Opening = { item: DataItemType; version: string };
    const [opening, setOpening] = useState<Opening>();
    const host = React.useContext(EditHost);
    const hosted = editVersion && show === undefined && host;
    const current = React.useRef<DataItemType>();
    React.useLayoutEffect(() => {
        if (!hosted) return;
        current.current = initialData;
        return () => { current.current = undefined; };
    }, [hosted, initialData]);

    function handleOpen() {
        const start = editVersion && { item: initialData, version: editVersion(initialData) };
        if (hosted) return hosted(renderModal(true, start));
        if (start) setOpening(start);
        setShowForm(true);
    }

    function renderModal(visible: boolean, opening?: Opening) {
        function handleClose() {
            // Spóźniony zapis po anulowaniu może zamknąć tylko własne okno.
            if (hosted) hosted(active => active === modal ? undefined : active);
            else setShowForm(false);
            onClose?.();
        }
        const modal = (
            <GeneralModal<DataItemType>
                onClose={handleClose}
                show={visible}
                isEditing={true}
                title={modalTitle}
                subtitle={modalSubtitle}
                headerBadge={headerBadge}
                repository={repository}
                onEdit={onEdit}
                beforeSubmit={opening && editVersion ? data => {
                    const item = hosted ? current.current : initialData;
                    if (!item || repository.currentItems[0]?.id !== opening.item.id || item.id !== opening.item.id ||
                        editVersion(item) !== opening.version)
                        throw new Error("Dane zmieniły się podczas edycji. Skopiuj swoje zmiany i otwórz formularz ponownie.");
                    return beforeSubmit ? beforeSubmit(data) : true;
                } : beforeSubmit}
                specialActionRoute={specialActionRoute}
                specialRetrieveActionRoute={specialRetrieveActionRoute}
                ModalBodyComponent={ModalBodyComponent}
                makeValidationSchema={makeValidationSchema}
                modalBodyProps={{
                    isEditing: true,
                    initialData: opening?.item ?? initialData,
                    additionalProps: additionalModalBodyProps,
                    contextData: contextData,
                }}
                fieldsToUpdate={fieldsToUpdate}
                dirtyEdit={dirtyEdit}
                shouldRetrieveDataBeforeEdit={shouldRetrieveDataBeforeEdit}
                size={size}
                enforceFocus={enforceFocus}
            />
        );
        return modal;
    }

    return (
        <>
            {show === undefined && <GeneraEditButton {...buttonProps} onClick={handleOpen} />}
            {!hosted && renderModal(show ?? showForm, opening)}
        </>
    );
}

/**wyświelta ikonę albo przycisk */
function GeneraEditButton(buttonProps: GeneralModalButtonButtonProps & { onClick: () => void }) {
    const {
        buttonCaption,
        buttonIsActive,
        buttonIsDisabled,
        buttonSize = "sm",
        buttonVariant = "outline-success",
        onClick,
        layout = "vertical",
        appearance = "legacy",
    } = {
        ...buttonProps,
    };
    if (!buttonCaption) {
        return <EditIconButton layout={layout} onClick={onClick} appearance={appearance} disabled={buttonIsDisabled} />;
    }
    const psClass = appearance === "ps" ? psButtonClass(buttonVariant, { active: buttonIsActive }) : undefined;
    if (psClass)
        return (
            <button key={buttonCaption} type="button" className={psClass} disabled={buttonIsDisabled} onClick={onClick}>
                {buttonCaption}
            </button>
        );
    else
        return (
            <Button
                key={buttonCaption}
                variant={buttonVariant}
                size={buttonSize}
                active={buttonIsActive}
                disabled={buttonIsDisabled}
                onClick={onClick}
            >
                {buttonCaption}
            </Button>
        );
}

/** Wyświetla przycisk i przypięty do niego modal
 * @param modalProps - właściwości modalu
 * - onAddNew - funkcja z obiektu nadrzędnego wywoływana po dodaniu nowego elementu
 * - ModalBodyComponent - komponent wyświetlany w modalu
 * - właściwości modalu
 * @param buttonProps - właściwości przycisku
 *
 */
export function GeneralAddNewModalButton<DataItemType extends RepositoryDataItem>({
    modalProps: {
        onAddNew, // funkcja z obiektu nadrzędnego wywoływana po dodaniu nowego elementu
        contextData,
        ModalBodyComponent,
        additionalModalBodyProps,
        modalTitle,
        modalSubtitle,
        headerBadge,
        repository,
        makeValidationSchema: validationSchema,
        size,
        enforceFocus,
    },
    buttonProps: {
        buttonCaption,
        buttonVariant = "outline-primary",
        buttonSize = "sm",
        buttonIsActive = false,
        buttonIsDisabled = false,
        "data-pomoc": pomocMarker,
        appearance = "legacy",
        layout,
    },
}: GeneralAddNewModalButtonProps<DataItemType>) {
    const [showForm, setShowForm] = useState(false);

    function handleOpen() {
        setShowForm(true);
    }
    function handleClose() {
        setShowForm(false);
    }
    const psClass = appearance === "ps" ? psButtonClass(buttonVariant, { active: buttonIsActive }) : undefined;
    return (
        <>
            {layout === "menu" ? (
                <Dropdown.Item as="button" type="button" data-pomoc={pomocMarker} onClick={handleOpen}>{buttonCaption}</Dropdown.Item>
            ) : psClass ? (
                <button
                    data-pomoc={pomocMarker}
                    key={buttonCaption}
                    type="button"
                    className={psClass}
                    disabled={buttonIsDisabled}
                    onClick={handleOpen}
                >
                    {buttonCaption}
                </button>
            ) : (
                <Button
                    data-pomoc={pomocMarker}
                    key={buttonCaption}
                    variant={buttonVariant}
                    size={buttonSize}
                    active={buttonIsActive}
                    disabled={buttonIsDisabled}
                    onClick={handleOpen}
                >
                    {buttonCaption}
                </Button>
            )}
            <GeneralModal<DataItemType>
                onClose={handleClose}
                show={showForm}
                isEditing={false}
                title={modalTitle}
                subtitle={modalSubtitle}
                headerBadge={headerBadge}
                repository={repository}
                onAddNew={onAddNew}
                ModalBodyComponent={ModalBodyComponent}
                makeValidationSchema={validationSchema}
                modalBodyProps={{
                    isEditing: false,
                    contextData: contextData,
                    additionalProps: additionalModalBodyProps,
                }}
                size={size}
                enforceFocus={enforceFocus}
            />
        </>
    );
}

/** Wyświetla ikonę kosza podłaczoną do Modala - nie przyjmuje ButtonProps */
export function GeneralDeleteModalButton<DataItemType extends RepositoryDataItem>({
    modalProps: { onDelete, modalTitle, modalSubtitle, initialData, repository },
    buttonProps,
}: GeneralDeleteModalButtonProps<DataItemType>) {
    const [showForm, setShowForm] = useState(false);
    const { layout = "vertical", appearance = "legacy" } = { ...buttonProps };
    const className = layout === "vertical" ? "icon icon-vertical" : "icon icon-horizontal";
    function handleOpen() {
        setShowForm(true);
    }
    function handleClose() {
        setShowForm(false);
    }

    async function handleDelete() {
        await repository.deleteItemNodeJS(initialData.id);
        onDelete(initialData.id);
    }
    return (
        <>
            <DeleteIconButton layout={layout} onClick={handleOpen} appearance={appearance} />

            <ConfirmModal
                onClose={handleClose}
                show={showForm}
                title={modalTitle}
                subtitle={modalSubtitle}
                onConfirm={handleDelete}
                prompt={`Czy na pewno chcesz usunąć ${"name" in initialData ? initialData?.name : "obiekt"}?`}
            />
        </>
    );
}

/** Wyświetla ikonę kopiowania podłączoną do Modala - nie przyjmuje ButtonProps */
export function GeneralCopyModalButton<DataItemType extends RepositoryDataItem>({
    modalProps: { onCopy, modalTitle, modalSubtitle, initialData, repository },
    buttonProps,
}: GeneralCopyModalButtonProps<DataItemType>) {
    const [showForm, setShowForm] = useState(false);
    const { layout = "vertical", appearance = "legacy" } = { ...buttonProps };

    function handleOpen() {
        setShowForm(true);
    }
    function handleClose() {
        setShowForm(false);
    }
    async function handleCopy() {
        const copiedData = await repository.copyItem(initialData);
        onCopy(copiedData);
        handleClose();
    }

    const itemName = "name" in initialData ? initialData?.name : "obiekt";
    const defaultTitle = modalTitle || "Kopiowanie";
    const defaultPrompt = `Czy na pewno chcesz skopiować ${itemName}?`;

    return (
        <>
            <CopyIconButton layout={layout} onClick={handleOpen} appearance={appearance} />

            <ConfirmModal
                onClose={handleClose}
                show={showForm}
                title={defaultTitle}
                subtitle={modalSubtitle}
                onConfirm={handleCopy}
                prompt={defaultPrompt}
            />
        </>
    );
}

export function PartialEditTrigger<DataItemType extends RepositoryDataItem = RepositoryDataItem>({
    modalProps: {
        onEdit,
        beforeSubmit,
        specialActionRoute,
        ModalBodyComponent,
        additionalModalBodyProps,
        modalTitle,
        modalSubtitle,
        initialData,
        repository,
        makeValidationSchema,
        fieldsToUpdate,
        contextData,
        size,
    },
    children,
    lazy = false,
}: GeneralEditModalButtonProps<DataItemType> & { children: JSX.Element; lazy?: boolean }) {
    const [showForm, setShowForm] = useState<boolean | undefined>(lazy ? undefined : false);

    function handleOpen() {
        setShowForm(true);
    }
    function handleClose() {
        setShowForm(false);
    }

    return (
        <>
            <span onClick={handleOpen} style={{ cursor: "pointer" }}>
                {children}
            </span>
            {showForm !== undefined && (
                <GeneralModal<DataItemType>
                    onClose={handleClose}
                    show={showForm}
                    isEditing={true}
                    title={modalTitle}
                    subtitle={modalSubtitle}
                    repository={repository}
                    onEdit={onEdit}
                    beforeSubmit={beforeSubmit}
                    specialActionRoute={specialActionRoute}
                    ModalBodyComponent={ModalBodyComponent}
                    makeValidationSchema={makeValidationSchema}
                    modalBodyProps={{
                        isEditing: true,
                        initialData: initialData,
                        additionalProps: additionalModalBodyProps,
                        contextData: contextData,
                    }}
                    fieldsToUpdate={fieldsToUpdate}
                    size={size}
                />
            )}
        </>
    );
}
