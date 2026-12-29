import React, { useState } from "react";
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
import { Col, Row } from "../../ui";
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

    const details = selectedObjectRoute ? buildDetailsPath(selectedObjectRoute, dataObject.id) : "";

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
    // Klik w przycisk w komórce też wybiera wiersz: okno edycji zapisuje repository.currentItems[0].
    // Ukryty przycisk wyboru woła onRowClick sam, a ukryty odnośnik tylko przechodzi do szczegółów.
    function isRealRowClick(e: React.SyntheticEvent) {
        const target = e.target as Element;
        return e.currentTarget.contains(target) && !target.closest("[data-row-skip]");
    }

    return (
        <Row
            onClick={(e) => {
                if (!isRealRowClick(e)) return;
                onRowClick(recordKey);
            }}
            onDoubleClick={(e) => {
                if (!isRealRowClick(e)) return;
                if (!selectedObjectRoute) return;
                const target = buildDetailsPath(selectedObjectRoute, dataObject.id);
                if (target) navigate(target, { state: { repository } });
            }}
            className={getRowClass({ isActive, isStriped })}
        >
            {tableStructure.map((column, index) => (
                <Col key={String(column.objectAttributeToShow || index)} {...getColSize(column)} xs={isActive ? 11 : 12} className="tw-min-w-0 tw-break-words">
                    {index === 0 && (
                        <>
                            <button type="button" data-row-skip className="tw-sr-only" aria-label={`Wybierz wiersz ${recordKey}`} aria-pressed={isActive}
                                onClick={() => onRowClick(recordKey)} />
                            {details && (
                                <Link to={details} data-row-skip state={{ repository }} aria-label={`Szczegóły wiersza ${dataObject.id}`}
                                    className="tw-sr-only focus-visible:tw-not-sr-only">
                                    Szczegóły
                                </Link>
                            )}
                        </>
                    )}
                    {tdBodyRender(column, dataObject)}
                </Col>
            ))}
            {isActive && (
                <Col xs="1">
                    <div className="tw-flex tw-justify-center">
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
    const { repository: tableRepository } = useFilterableTableContext<DataItemType>();
    const repository = sectionRepository || tableRepository;
    const buttonProps = { layout };
    const [isMenuExpanded, setIsMenuExpanded] = useState(false);

    // Oblicz isDeletable - może być boolean lub funkcja
    const canDelete = typeof isDeletable === "function" ? isDeletable(dataObject) : isDeletable;
    const showMenuExpand = (canDelete && !!handleDeleteObject) || submenuActionMenuComponents.length > 0;

    function toggleMenu() {
        setIsMenuExpanded((prevState) => !prevState);
    }

    return (
        <div
            role="group"
            aria-label={`Działania wiersza ${dataObject.id}`}
            className={`tw-flex ${
                layout === "vertical" ? "tw-flex-col tw-items-start" : "tw-flex-row tw-items-center"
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
export function getRowClass({ isActive, isStriped }: { isActive: boolean; isStriped: boolean }) {
    return [
        // Wybór wiersza klawiaturą idzie przez ukryty przycisk, więc jego fokus pokazuje cały wiersz.
        "has-[[aria-pressed]:focus-visible]:tw-outline has-[[aria-pressed]:focus-visible]:tw-outline-ps has-[[aria-pressed]:focus-visible]:tw-outline-ps-focus",
        "tw-relative tw-mx-0 tw-mb-2 tw-px-4 tw-py-ps-12 tw-rounded-ps-md tw-border-ps tw-border-solid tw-border-ps-border",
        isActive
            ? "tw-bg-ps-surface-selected tw-shadow-[inset_4px_0_var(--ps-primary)]"
            : `${isStriped ? "tw-bg-ps-surface-subtle" : "tw-bg-ps-surface"} hover:tw-bg-ps-surface-hover tw-cursor-pointer`,
    ].join(" ");
}
