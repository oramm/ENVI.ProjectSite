import React, { useState } from "react";
import { PsAppearance, psButtonClass, psIconButton } from "../../psAppearance";
import { Link, useNavigate } from "react-router-dom";
import { RepositoryDataItem } from "../../../../Typings/bussinesTypes";
import RepositoryReact from "../../../React/RepositoryReact";
import { GeneralDeleteModalButton, GeneralCopyModalButton } from "../../Modals/GeneralModalButtons";
import {
    SpecificDeleteModalButtonProps,
    SpecificEditModalButtonProps,
    SpecificCopyModalButtonProps,
} from "../../Modals/ModalsTypes";
import { GDDocFileIconLink, GDFolderIconLink, MenuExpandIconButton } from "../CommonComponents";
import { RowProviders, useFilterableTableContext, useRowActions, useRowConfig } from "./FilterableTableContext";
import { RowActionMenuItemProps, RowStructure } from "./FilterableTableTypes";
import { Col, Row } from "react-bootstrap";
import { getColSize } from "./ResultSetTable";
import { buildDetailsPath } from "../../../React/Tools/ToolsRouting";

export type FilterTableRowProps<DataItemType extends RepositoryDataItem> = {
    dataObject: DataItemType;
    /** Unieważnia memoizację także po mutacji rekordu w miejscu. */
    dataRevision?: number;
    /** Terminy w komórkach zależą od dnia także bez zmiany danych. */
    localDay?: string;
    isActive: boolean;
    isStriped: boolean;
    onDoubleClick?: (object: DataItemType) => void;
    recordKey?: number | string;
    onRowClick: (id: number | string) => void;
};

// Przy bezpośrednim montażu nie ma adaptera z ResultSetTable.
export function FilterableTableRow<Item extends RepositoryDataItem>(props: FilterTableRowProps<Item>) {
    return <RowProviders><TableRowContent {...props} /></RowProviders>;
}

export function TableRowContent<DataItemType extends RepositoryDataItem>({
    dataObject,
    recordKey = dataObject.id,
    isActive,
    isStriped,
    onRowClick,
}: FilterTableRowProps<DataItemType>): JSX.Element {
    const navigate = useNavigate();
    const { handleEditObject, handleCopyObject, handleDeleteObject } = useRowActions<DataItemType>();
    const {
        appearance,
        selectedObjectRoute,
        tableStructure,
        EditButtonComponent,
        RowActionMenuComponents,
        isDeletable,
        isCopyable,
        repository,
        shouldRetrieveDataBeforeEdit,
        specialRetrieveActionRoute,
    } = useRowConfig<DataItemType>();

    const ps = appearance === "ps";
    const selectionIcon = ps && tableStructure[0]?.selectionIcon;
    const details = ps && (!selectionIcon || isActive) && selectedObjectRoute ? buildDetailsPath(selectedObjectRoute, dataObject.id) : "";

    function tdBodyRender(columnStructure: RowStructure<DataItemType>, dataObject: DataItemType) {
        if (columnStructure.objectAttributeToShow !== undefined) {
            const key = columnStructure.objectAttributeToShow;
            return String(dataObject[key] ?? "");
        }
        if (columnStructure.renderTdBody !== undefined) return columnStructure.renderTdBody(dataObject, isActive);
        return "";
    }

    // React bubbluje syntetyczne eventy przez drzewo komponentów, nie DOM — klik w modalu
    // (Portal, poza wierszem w DOM) trafiłby tu mimo braku realnego zawierania.
    function isRealRowClick(e: React.SyntheticEvent) {
        const target = e.target as Element;
        return e.currentTarget.contains(target) &&
            (!ps || !target.closest("button, a, input, select, textarea, [role='button']"));
    }

    return (
        <Row
            onClick={(e) => {
                if (!isRealRowClick(e)) return;
                if (ps) e.currentTarget.querySelector<HTMLButtonElement>("button[aria-pressed]")?.focus();
                onRowClick(recordKey);
            }}
            onDoubleClick={(e) => {
                if (!isRealRowClick(e)) return;
                if (!selectedObjectRoute) return;
                const target = buildDetailsPath(selectedObjectRoute, dataObject.id);
                if (target) navigate(target, { state: { repository } });
            }}
            className={getRowClass({ isActive, isStriped, appearance })}
        >
            {tableStructure.map((column, index) => {
                const key = String(column.objectAttributeToShow || index);
                const content = tdBodyRender(column, dataObject);
                if (!ps) return <Col key={key} {...getColSize(column)} xs={isActive ? 11 : 12}>{content}</Col>;
                const action = ps && index === 0 ? column.selectionAction?.(dataObject) : undefined;
                const icon = selectionIcon && index === 0;
                return (
                    <Col key={key} {...getColSize(column)} xs={12} className="tw-min-w-0 tw-break-words">
                        {index === 0 && (
                            <div className={icon ? "tw-text-center" : "tw-flex tw-flex-wrap tw-gap-ps-8 tw-mb-ps-8"}>
                                <button type="button" className={icon ? psIconButton : psButtonClass("outline-primary", { active: isActive })}
                                    data-row-key={action ? recordKey : undefined} aria-label={action?.label ?? `Wybierz wiersz ${recordKey}`} aria-pressed={isActive}
                                    onClick={() => onRowClick(recordKey)}>
                                    {action?.content ?? (icon ? content : "Wybierz")}
                                </button>
                                {details && (
                                    <Link to={details} state={{ repository }} aria-label={`Szczegóły wiersza ${dataObject.id}`}
                                        className="tw-inline-flex tw-items-center tw-text-ps-primary-outline hover:tw-text-ps-primary-outline-hover focus-visible:tw-outline focus-visible:tw-outline-ps focus-visible:tw-outline-ps-focus focus-visible:tw-outline-offset-ps">
                                        Szczegóły
                                    </Link>
                                )}
                            </div>
                        )}
                        {!icon && content}
                    </Col>
                );
            })}
            {isActive && (
                <Col xs="1" className={ps ? "tw-min-w-ps-touch" : undefined}>
                    <div className="d-flex justify-content-center">
                        {" "}
                        <RowActionMenu
                            dataObject={dataObject}
                            handleEditObject={handleEditObject}
                            handleCopyObject={handleCopyObject}
                            EditButtonComponent={EditButtonComponent}
                            rowActionMenuComponents={RowActionMenuComponents}
                            handleDeleteObject={handleDeleteObject}
                            isDeletable={isDeletable}
                            isCopyable={isCopyable}
                            shouldRetrieveDataBeforeEdit={shouldRetrieveDataBeforeEdit}
                            specialRetrieveActionRoute={specialRetrieveActionRoute}
                        />
                    </div>
                </Col>
            )}
        </Row>
    );
}

interface RowActionMenuProps<DataItemType extends RepositoryDataItem> {
    dataObject: DataItemType;
    sectionRepository?: RepositoryReact;
    handleEditObject?: (object: DataItemType) => void;
    handleCopyObject?: (object: DataItemType) => void;
    EditButtonComponent?: React.ComponentType<SpecificEditModalButtonProps<DataItemType>>;
    /** dodatkowe akcje wiersza (ikony) — np. "Odpowiedz" na liście pism */
    rowActionMenuComponents?: React.ComponentType<RowActionMenuItemProps<DataItemType>>[];
    submenuActionMenuComponents?: React.ComponentType<RowActionMenuItemProps<DataItemType>>[];
    handleDeleteObject?: (objectId: number) => void;
    isDeletable: boolean | ((item: DataItemType) => boolean);
    isCopyable?: boolean;
    layout?: "vertical" | "horizontal";
    shouldRetrieveDataBeforeEdit?: boolean;
    specialRetrieveActionRoute?: string;
    submenuItems?: React.ComponentType<SpecificEditModalButtonProps<DataItemType>>[];
}

export function RowActionMenu<DataItemType extends RepositoryDataItem>({
    dataObject,
    handleEditObject,
    handleCopyObject,
    EditButtonComponent,
    rowActionMenuComponents = [],
    submenuActionMenuComponents = [],
    handleDeleteObject,
    isDeletable,
    isCopyable = false,
    layout = "vertical",
    sectionRepository,
    shouldRetrieveDataBeforeEdit = false,
    specialRetrieveActionRoute,
    submenuItems = [],
}: RowActionMenuProps<DataItemType>) {
    const { repository: tableRepository, appearance } = useFilterableTableContext<DataItemType>();
    const repository = sectionRepository || tableRepository;
    const buttonProps = appearance === "ps" ? { layout, appearance } : { layout };
    const [isMenuExpanded, setIsMenuExpanded] = useState(false);

    // Oblicz isDeletable - może być boolean lub funkcja
    const canDelete = typeof isDeletable === "function" ? isDeletable(dataObject) : isDeletable;
    const showMenuExpand = (canDelete && !!handleDeleteObject) || submenuActionMenuComponents.length > 0;

    function toggleMenu() {
        setIsMenuExpanded((prevState) => !prevState);
    }

    return (
        <div
            role={appearance === "ps" ? "group" : undefined}
            aria-label={appearance === "ps" ? `Działania wiersza ${dataObject.id}` : undefined}
            className={`d-flex ${
                layout === "vertical" ? "flex-column align-items-start" : "flex-row align-items-center"
            }`}
        >
            {dataObject._gdFolderUrl && <GDFolderIconLink {...buttonProps} folderUrl={dataObject._gdFolderUrl} />}
            {dataObject._documentOpenUrl && (
                <GDDocFileIconLink {...buttonProps} folderUrl={dataObject._documentOpenUrl} />
            )}{" "}
            {EditButtonComponent && handleEditObject && (
                <EditButtonComponent
                    modalProps={{
                        onEdit: handleEditObject,
                        initialData: dataObject,
                        shouldRetrieveDataBeforeEdit,
                        specialRetrieveActionRoute,
                        repository: repository as RepositoryReact<any>,
                    }}
                    buttonProps={buttonProps}
                />
            )}{" "}
            {rowActionMenuComponents.map((RowActionComponent, index) => (
                <RowActionComponent key={index} dataObject={dataObject} {...buttonProps} />
            ))}
            {isCopyable && handleCopyObject && (
                <CopyModalButton
                    modalProps={{
                        onCopy: handleCopyObject,
                        initialData: dataObject,
                        repository: repository as RepositoryReact<DataItemType>,
                    }}
                    buttonProps={buttonProps}
                />
            )}
            {showMenuExpand && (
                <>
                    <MenuExpandIconButton {...buttonProps} expanded={isMenuExpanded} onClick={toggleMenu} />
                    {isMenuExpanded && (
                        <>
                            {canDelete && handleDeleteObject && (
                                <DeleteModalButton
                                    modalProps={{
                                        onDelete: handleDeleteObject,
                                        initialData: dataObject,
                                        repository,
                                    }}
                                    buttonProps={buttonProps}
                                />
                            )}
                            {submenuActionMenuComponents.map((SubmenuAction, index) => (
                                <SubmenuAction key={index} dataObject={dataObject} {...buttonProps} />
                            ))}
                            {submenuItems.map(
                                (SubmenuItem, index) =>
                                    handleEditObject && (
                                        <SubmenuItem
                                            key={index}
                                            modalProps={{
                                                onEdit: handleEditObject,
                                                initialData: dataObject,
                                                repository: repository as RepositoryReact<DataItemType>,
                                            }}
                                            buttonProps={{ ...buttonProps, buttonCaption: "Edytuj" }}
                                        />
                                    )
                            )}
                        </>
                    )}
                </>
            )}
        </div>
    );
}

export function DeleteModalButton<DataItemType extends RepositoryDataItem>({
    modalProps: { onDelete, initialData, repository },
    buttonProps,
}: SpecificDeleteModalButtonProps<DataItemType>) {
    const name = "name" in initialData ? initialData.name : undefined;
    const modalTitle = "Usuwanie " + (name || "wybranego elementu");

    return (
        <GeneralDeleteModalButton<DataItemType>
            modalProps={{
                onDelete,
                modalTitle,
                repository,
                initialData,
            }}
            buttonProps={buttonProps}
        />
    );
}

export function CopyModalButton<DataItemType extends RepositoryDataItem>({
    modalProps: { onCopy, initialData, repository },
    buttonProps,
}: SpecificCopyModalButtonProps<DataItemType>) {
    const name = "name" in initialData ? initialData.name : undefined;
    const modalTitle = "Kopiowanie " + (name || "wybranego elementu");

    return (
        <GeneralCopyModalButton<DataItemType>
            modalProps={{
                onCopy,
                modalTitle,
                repository,
                initialData,
            }}
            buttonProps={buttonProps}
        />
    );
}

/**
 * Returns a string with the class names for the row based on the active state and striped row state.
 */
export function getRowClass({ isActive, isStriped, appearance }: {
    isActive: boolean;
    isStriped: boolean;
    appearance?: PsAppearance;
}) {
    if (appearance === "ps") {
        return [
            "gx-0 tw-mx-0 tw-min-w-0 tw-font-ps tw-text-ps-base tw-leading-ps-normal tw-text-ps-text",
            "tw-rounded-ps-md tw-border-ps tw-border-solid tw-border-ps-border tw-px-ps-12 md:tw-px-ps-16 tw-py-ps-12",
            isActive ? "tw-bg-ps-surface-selected tw-border-l-ps-primary" :
                isStriped ? "tw-bg-ps-surface-subtle" : "tw-bg-ps-surface",
            !isActive && "hover:tw-bg-ps-surface-hover",
        ].filter(Boolean).join(" ");
    }
    return [
        "p-3 mb-2 rounded shadow-sm mx-0",
        isStriped && !isActive && "bg-light rounded shadow-sm",
        isActive && "bg-primary bg-opacity-10 border-start border-4 border-primary",
        !isActive && "row-hover",
    ]
        .filter(Boolean)
        .join(" ");
}
