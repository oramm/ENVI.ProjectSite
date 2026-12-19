import React from "react";
import { Col, Row } from "react-bootstrap";
import { RepositoryDataItem } from "../../../../Typings/bussinesTypes";
import { RowProviders, useFilterableTableContext } from "./FilterableTableContext";
import { RowStructure } from "./FilterableTableTypes";
import { TableRowContent } from "./FilterableTableRow";
import ErrorBoundary from "../../Modals/ErrorBoundary";

const FlatRow = React.memo(TableRowContent) as typeof TableRowContent;

export type ResultSetTableProps<DataItemType extends RepositoryDataItem> = {
    showTableHeader: boolean;
    onRowClick: (id: number, parentSectionId?: string) => void;
    filteredObjects?: DataItemType[];
    isStriped?: boolean;
    /** ID sekcji rodzica dla liści (używane do podświetlenia ścieżki przy kliknięciu) */
    parentSectionId?: string;
};

export function ResultSetTable<DataItemType extends RepositoryDataItem>({
    showTableHeader,
    onRowClick,
    filteredObjects,
    isStriped = true,
    parentSectionId,
}: ResultSetTableProps<DataItemType>) {
    const { objects, dataRevision, activeRowId, activeSectionId, tableStructure } = useFilterableTableContext<DataItemType>();
    const objectsToShow = filteredObjects ?? objects;
    // Drzewa i dawny Provider bez rewizji zachowują pełne renderowanie.
    const TableRow = dataRevision !== undefined && !parentSectionId && !filteredObjects ? FlatRow : TableRowContent;
    const select = React.useCallback((id: number) => onRowClick(id, parentSectionId), [onRowClick, parentSectionId]);

    return (
        <RowProviders>
            <div>
                {showTableHeader && (
                    <div className="d-none d-md-block">
                        <Row className="fw-bold text-secondary p-3 mx-0">
                            {tableStructure.map((column, index) => (
                                <Col key={column.header || index} {...getColSize(column)} className="text-center">
                                    {renderHeaderBody(column)}
                                </Col>
                            ))}
                        </Row>
                    </div>
                )}
                <div className="d-flex flex-column gap-2">
                    {objectsToShow.map((dataObject, index) => {
                        const isActive = dataObject.id === activeRowId && (!parentSectionId || parentSectionId === activeSectionId);
                        const isStripedRow = isStriped && objectsToShow.length > 5 && index % 2 === 1;

                        return (
                            <ErrorBoundary key={dataObject.id}>
                                <div>
                                    <TableRow<DataItemType>
                                        dataRevision={dataRevision}
                                        dataObject={dataObject}
                                        isActive={isActive}
                                        isStriped={isStripedRow}
                                        onRowClick={select}
                                    />
                                </div>
                            </ErrorBoundary>
                        );
                    })}
                </div>
            </div>
        </RowProviders>
    );
}

export function renderHeaderBody<DataItemType extends RepositoryDataItem>(column: RowStructure<DataItemType>) {
    if (column.header) return column.header;
    if (!column.renderThBody) return "";
    return column.renderThBody();
}

export function getColSize(column: RowStructure<any>) {
    return {
        xs: 12,
        sm: column.colSm || 11,
        md: column.colMd,
        lg: column.colLg,
    };
}
