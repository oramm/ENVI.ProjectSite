import React from "react";
import { Col, Row } from "../../ui";
import { RepositoryDataItem } from "../../../../Typings/bussinesTypes";
import { RowProviders, useFilterableTableContext } from "./FilterableTableContext";
import { RowStructure } from "./FilterableTableTypes";
import { TableRowContent } from "./FilterableTableRow";
import ErrorBoundary from "../../Modals/ErrorBoundary";
import { IncrementalRows, IncrementalOptions } from "./IncrementalRows";

const FlatRow = React.memo(TableRowContent) as typeof TableRowContent;

// Jeden zegar dla całej płaskiej listy. Lokalna północ uwzględnia zmianę czasu.
function useLocalDay(enabled: boolean) {
    const [day, setDay] = React.useState(() => new Date().toDateString());
    React.useEffect(() => {
        if (!enabled) return;
        let timer: number;
        function refresh() {
            const now = new Date();
            setDay(now.toDateString());
            const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
            timer = window.setTimeout(refresh, midnight.getTime() - now.getTime());
        }
        function onVisibilityChange() {
            if (document.hidden) return;
            window.clearTimeout(timer);
            refresh();
        }
        refresh();
        document.addEventListener("visibilitychange", onVisibilityChange);
        return () => {
            document.removeEventListener("visibilitychange", onVisibilityChange);
            window.clearTimeout(timer);
        };
    }, [enabled]);
    return day;
}

export type ResultSetTableProps<DataItemType extends RepositoryDataItem> = {
    incremental?: IncrementalOptions<DataItemType>;
    showTableHeader: boolean;
    rowKey?: (item: DataItemType) => string;
    onRowClick: (id: number | string, parentSectionId?: string) => void;
    filteredObjects?: DataItemType[];
    isStriped?: boolean;
    /** ID sekcji rodzica dla liści (używane do podświetlenia ścieżki przy kliknięciu) */
    parentSectionId?: string;
};

export function ResultSetTable<DataItemType extends RepositoryDataItem>({
    showTableHeader,
    onRowClick,
    rowKey,
    filteredObjects,
    isStriped = true,
    incremental,
    parentSectionId,
}: ResultSetTableProps<DataItemType>) {
    const { id, objects, dataRevision, activeRowId, activeSectionId, tableStructure } = useFilterableTableContext<DataItemType>();
    const objectsToShow = filteredObjects ?? objects;
    // Drzewa i dawny Provider bez rewizji zachowują pełne renderowanie.
    const memoized = dataRevision !== undefined && !parentSectionId && !filteredObjects;
    const TableRow = memoized ? FlatRow : TableRowContent;
    const localDay = useLocalDay(memoized);
    const select = React.useCallback((id: number | string) => onRowClick(id, parentSectionId), [onRowClick, parentSectionId]);

    const listClass = "tw-flex tw-flex-col tw-gap-2";
    const renderRow = (dataObject: DataItemType, index: number) => {
        const key = rowKey?.(dataObject) ?? dataObject.id;
        const isActive = key === activeRowId && (!parentSectionId || parentSectionId === activeSectionId);
        const isStripedRow = isStriped && objectsToShow.length > 5 && index % 2 === 1;

        return (
            <ErrorBoundary key={key}>
                <div>
                    <TableRow<DataItemType>
                        dataRevision={dataRevision}
                        localDay={localDay}
                        dataObject={dataObject}
                        recordKey={key}
                        isActive={isActive}
                        isStriped={isStripedRow}
                        onRowClick={select}
                    />
                </div>
            </ErrorBoundary>
        );
    };

    return (
        <RowProviders>
            <div>
                {showTableHeader && (
                    <div className="tw-hidden md:tw-block">
                        <Row className="tw-font-ps-bold tw-text-ps-text-secondary tw-p-4 tw-mx-0">
                            {tableStructure.map((column, index) => (
                                <Col key={column.header || index} {...getColSize(column)} className="tw-text-center">
                                    {renderHeaderBody(column)}
                                </Col>
                            ))}
                        </Row>
                    </div>
                )}
                {incremental ? (
                    <IncrementalRows {...incremental} rows={objectsToShow} id={id} renderRow={renderRow}
                        rowKey={rowKey} activeRowId={activeRowId} className={listClass} />
                ) : <div className={listClass}>{objectsToShow.map(renderRow)}</div>}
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
