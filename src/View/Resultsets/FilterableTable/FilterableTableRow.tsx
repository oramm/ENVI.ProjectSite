import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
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
    onRowClick: (id: number) => void;
};

// Przy bezpośrednim montażu nie ma adaptera z ResultSetTable.
export function FilterableTableRow<Item extends RepositoryDataItem>(props: FilterTableRowProps<Item>) {
    return <RowProviders><TableRowContent {...props} /></RowProviders>;
}

export function TableRowContent<DataItemType extends RepositoryDataItem>({
    dataObject,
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
        return e.currentTarget.contains(e.target as Node);
    }

    return (
        <Row
            onClick={(e) => {
                if (!isRealRowClick(e)) return;
                onRowClick(dataObject.id);
            }}
            onDoubleClick={(e) => {
                if (!isRealRowClick(e)) return;
                if (!selectedObjectRoute) return;
                const target = buildDetailsPath(selectedObjectRoute, dataObject.id);
                if (target) navigate(target, { state: { repository } });
            }}
            className={`${getRowClass({ isActive, isStriped })}`}
        >
            {tableStructure.map((column, index) => {
                const key = String(column.objectAttributeToShow || index);
                // xs jest nadpisywane celowo: 11/12 dla isActive (rezerwacja dla RowActionMenu), 12/12 dla inactive
                return (
                    <Col key={key} {...getColSize(column)} xs={isActive ? 11 : 12}>
                        {tdBodyRender(column, dataObject)}
                    </Col>
                );
            })}
            {isActive && (
                <Col xs="1">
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
    const { repository: tableRepository } = useFilterableTableContext<DataItemType>();
    const repository = sectionRepository || tableRepository;
    const [isMenuExpanded, setIsMenuExpanded] = useState(false);

    // Oblicz isDeletable - może być boolean lub funkcja
    const canDelete = typeof isDeletable === "function" ? isDeletable(dataObject) : isDeletable;
    const showMenuExpand = (canDelete && !!handleDeleteObject) || submenuActionMenuComponents.length > 0;

    function toggleMenu() {
        setIsMenuExpanded((prevState) => !prevState);
    }

    return (
        <div
            className={`d-flex ${
                layout === "vertical" ? "flex-column align-items-start" : "flex-row align-items-center"
            }`}
        >
            {dataObject._gdFolderUrl && <GDFolderIconLink layout={layout} folderUrl={dataObject._gdFolderUrl} />}
            {dataObject._documentOpenUrl && (
                <GDDocFileIconLink layout={layout} folderUrl={dataObject._documentOpenUrl} />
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
                    buttonProps={{ layout }}
                />
            )}{" "}
            {rowActionMenuComponents.map((RowActionComponent, index) => (
                <RowActionComponent key={index} dataObject={dataObject} layout={layout} />
            ))}
            {isCopyable && handleCopyObject && (
                <CopyModalButton
                    modalProps={{
                        onCopy: handleCopyObject,
                        initialData: dataObject,
                        repository: repository as RepositoryReact<DataItemType>,
                    }}
                    buttonProps={{ layout }}
                />
            )}
            {showMenuExpand && (
                <>
                    <MenuExpandIconButton layout={layout} onClick={toggleMenu} />
                    {isMenuExpanded && (
                        <>
                            {canDelete && handleDeleteObject && (
                                <DeleteModalButton
                                    modalProps={{
                                        onDelete: handleDeleteObject,
                                        initialData: dataObject,
                                        repository,
                                    }}
                                    buttonProps={{ layout }}
                                />
                            )}
                            {submenuActionMenuComponents.map((SubmenuAction, index) => (
                                <SubmenuAction key={index} dataObject={dataObject} layout={layout} />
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
                                            buttonProps={{ layout, buttonCaption: "Edytuj" }}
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
        "p-3 mb-2 rounded shadow-sm mx-0",
        isStriped && !isActive && "bg-light rounded shadow-sm",
        isActive && "bg-primary bg-opacity-10 border-start border-4 border-primary",
        !isActive && "row-hover",
    ]
        .filter(Boolean)
        .join(" ");
}
