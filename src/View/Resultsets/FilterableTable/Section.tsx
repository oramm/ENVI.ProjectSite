import React, { useEffect, useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import { RepositoryDataItem } from "../../../../Typings/bussinesTypes";
import RepositoryReact from "../../../React/RepositoryReact";
import { SpecificAddNewModalButtonProps, SpecificEditModalButtonProps } from "../../Modals/ModalsTypes";
import "./FilterableTable.css";
import { useFilterableTableContext } from "./FilterableTableContext";
import { RowActionMenu } from "./FilterableTableRow";
import { RowActionMenuItemProps } from "./FilterableTableTypes";
import { ResultSetTable, ResultSetTableProps } from "./ResultSetTable";
import { ExpandTrigger, ToggleExpandButton } from "./ToggleExpandButton";
import { buildDetailsPath } from "../../../React/Tools/ToolsRouting";

/** Struktura danych sekcji (poziomu) - element Props dla komponentu Section
 * @param SectionNode.repository - repozytorium z danymi
 * @param SectionNode.dataItem - obiekt z danymi sekcji
 * @param SectionNode.title - tytuł sekcji (JSX) - może zawierać dedykowane style CSS
 */
export type SectionNode<LeafDataItemType extends RepositoryDataItem> = {
    id: string;
    level: number;
    type: string;
    childrenNodesType?: string;
    repository: RepositoryReact;
    dataItem: RepositoryDataItem;
    title: JSX.Element;
    children: SectionNode<LeafDataItemType>[];
    EditButtonComponent?: React.ComponentType<SpecificEditModalButtonProps<RepositoryDataItem>>;
    AddNewButtonComponent?: React.ComponentType<SpecificAddNewModalButtonProps<RepositoryDataItem>>;
    /** dodatkowe akcje w menu akcji sekcji (ikony) — np. "Spis spraw" przy kontrakcie */
    rowActionMenuComponents?: React.ComponentType<RowActionMenuItemProps<RepositoryDataItem>>[];
    submenuActionMenuComponents?: React.ComponentType<RowActionMenuItemProps<RepositoryDataItem>>[];
    leaves?: LeafDataItemType[];
    isInAccordion?: boolean;
    /** Kontroluje stan akordeonu przy montowaniu — domyślnie true (rozwinięty) */
    initialExpanded?: boolean;
    isDeletable?: boolean;
    editHandler?: (node: SectionNode<LeafDataItemType>) => void;
    shouldRetrieveDataBeforeEdit?: boolean;
    specialRetrieveActionRoute?: string;
    selectedObjectRoute?: string;
    borderColor?: string;
};

export type SectionProps<DataItemType extends RepositoryDataItem> = {
    sectionNode: SectionNode<DataItemType>;
    resulsetTableProps: ResultSetTableProps<DataItemType>;
    onClick: (sectionNode: SectionNode<DataItemType>) => void;
    childrenExpandTrigger?: ExpandTrigger;
};

export function Section<DataItemType extends RepositoryDataItem>({
    sectionNode,
    resulsetTableProps,
    onClick,
    childrenExpandTrigger,
}: SectionProps<DataItemType>) {
    const { activePathSet, editingSectionId, globalExpandTrigger } =
        useFilterableTableContext<DataItemType>();
    // Tło: czy sekcja jest na ścieżce od korzenia do aktywnej
    const isOnActivePath = activePathSet.has(sectionNode.id);
    // Menu: czy to jest aktualnie edytowana sekcja
    const isEditing = editingSectionId === sectionNode.id;
    const [expanded, setExpanded] = useState(sectionNode.initialExpanded !== false);
    const [localExpandTrigger, setLocalExpandTrigger] = useState<ExpandTrigger>(null);

    useEffect(() => {
        if (globalExpandTrigger) setExpanded(globalExpandTrigger.action === "EXPAND");
    }, [globalExpandTrigger]);

    useEffect(() => {
        if (childrenExpandTrigger) setExpanded(childrenExpandTrigger.action === "EXPAND");
    }, [childrenExpandTrigger]);

    const { isInAccordion, borderColor } = sectionNode;
    const accordionClassName = borderColor ? "tw-mb-6 section-accordion section-card" : "tw-mb-2 section-accordion";
    const body = (
        <SectionBody
            resulsetTableProps={resulsetTableProps}
            sectionNode={sectionNode}
            onClick={onClick}
            localExpandTrigger={localExpandTrigger}
        />
    );

    return (
        <div id={sectionNode.id} className={isInAccordion ? accordionClassName : undefined}
            style={isInAccordion && borderColor ? { borderLeftColor: borderColor } : undefined}>
            <SectionHeader
                sectionNode={sectionNode}
                isOnActivePath={isOnActivePath}
                isEditing={isEditing}
                onClick={onClick}
                localExpandTrigger={localExpandTrigger}
                setLocalExpandTrigger={setLocalExpandTrigger}
                expanded={isInAccordion ? expanded : undefined}
                onToggle={() => setExpanded(!expanded)}
            />
            {isInAccordion ? <div hidden={!expanded}><div className="tw-py-2">{body}</div></div> : body}
        </div>
    );
}
type SectionHeaderProps<DataItemType extends RepositoryDataItem> = {
    sectionNode: SectionNode<DataItemType>;
    onClick: (sectionNode: SectionNode<DataItemType>) => void;
    /** Czy sekcja jest na ścieżce od korzenia do aktywnej (dla tła) */
    isOnActivePath: boolean;
    /** Czy to jest aktualnie edytowana sekcja (dla menu) */
    isEditing: boolean;
    localExpandTrigger: ExpandTrigger;
    setLocalExpandTrigger: React.Dispatch<React.SetStateAction<ExpandTrigger>>;
    /** Puste, gdy sekcja się nie zwija */
    expanded?: boolean;
    onToggle: () => void;
};

/** Rozmiar i grubość tytułu maleją z poziomem sekcji (1, 2, dalsze). */
const titleClasses = ["tw-text-ps-xl tw-font-ps-medium", "tw-text-ps-lg tw-font-ps-medium", "tw-text-ps-lg tw-font-ps-normal"];

/** Zdarzenia z okna otwartego z nagłówka React też tu przekazuje, choć okno leży poza nim. */
const isFromPortal = (event: React.MouseEvent) => !event.currentTarget.contains(event.target as Element);
/** Przyciski nagłówka: menu, status, „Dodaj…”. */
const isOnControl = (event: React.MouseEvent) =>
    !!(event.target as Element).closest("a, button:not([data-section-toggle]), [role='button'], [role='menu'], [role='menuitem']");

function SectionHeader<DataItemType extends RepositoryDataItem>({
    sectionNode,
    onClick,
    isOnActivePath,
    isEditing,
    localExpandTrigger,
    setLocalExpandTrigger,
    expanded,
    onToggle,
}: SectionHeaderProps<DataItemType>) {
    const navigate = useNavigate();
    const titleId = useId();
    const { handleDeleteSection, handleEditSection, refreshSectionsAfterMutation } = useFilterableTableContext<DataItemType>();
    const { selectedObjectRoute, dataItem } = sectionNode;

    function handleClick(event: React.MouseEvent<HTMLDivElement>) {
        if (isFromPortal(event)) return;
        onClick(sectionNode);
        if (expanded !== undefined && !isOnControl(event)) onToggle();
    }

    function handleDoubleClick(event: React.MouseEvent<HTMLDivElement>) {
        if (!selectedObjectRoute || isFromPortal(event) || isOnControl(event)) return;
        const target = buildDetailsPath(selectedObjectRoute, dataItem.id);
        if (target) navigate(target);
    }

    const hasCustomBorder = !!sectionNode.borderColor;

    // Base classes
    let computedClassName = `
        tw-relative tw-flex tw-flex-col md:tw-flex-row md:tw-justify-between tw-items-start md:tw-items-center tw-w-full section-header
        has-[[data-section-toggle]:focus-visible]:tw-outline has-[[data-section-toggle]:focus-visible]:tw-outline-ps has-[[data-section-toggle]:focus-visible]:tw-outline-ps-focus
    `;

    // Apply specific variants
    if (hasCustomBorder) {
        // "Card Header" style - clean, large padding, transparent base
        computedClassName += " tw-p-4";
    } else {
        // "Default Header" style - smaller padding
        computedClassName += " tw-px-2 tw-py-1 tw-rounded-ps-md";
    }

    // Active & Hover states (Colors)
    // Tło: podświetlone dla wszystkich sekcji na ścieżce od korzenia
    if (isOnActivePath) {
        computedClassName += " state-active";
    } else {
        computedClassName += " state-hover";
    }

    return (
        <div
            className={computedClassName}
            onClick={handleClick}
            onDoubleClick={handleDoubleClick}
        >
            {/* Tytuł bywa z własnym przyciskiem (status), więc sam nie może być przyciskiem. Klik dochodzi do nagłówka. */}
            {expanded !== undefined && <button type="button" data-section-toggle className="tw-sr-only" aria-expanded={expanded} aria-labelledby={titleId} />}
            {/* LEWA STRONA – TITLE */}
            <div className="tw-flex tw-items-center tw-gap-2 tw-grow">
                <div id={titleId} className={`tw-grow [overflow-wrap:anywhere] tw-text-ps-text ${titleClasses[Math.min(sectionNode.level, 3) - 1]}`}>
                    {sectionNode.title}
                </div>

                {(sectionNode.leaves?.length || sectionNode.children.length) > 5 && (
                    <span className="tw-text-ps-text-secondary tw-text-ps-sm tw-shrink-0">
                        [{sectionNode.leaves?.length || sectionNode.children.length} pozycji]
                    </span>
                )}
            </div>

            {/* PRAWA STRONA – MENU (tylko dla aktualnie edytowanej sekcji) */}
            {isEditing && (
                <div
                    className="
                                tw-flex tw-items-center tw-gap-2 tw-shrink-0 tw-mt-2 md:tw-mt-0
                            "
                >
                    {sectionNode.children.length > 0 && sectionNode.type !== "casetype" && (
                        <ToggleExpandButton
                            expandTrigger={localExpandTrigger}
                            setExpandTrigger={setLocalExpandTrigger}
                            collapseTitle="Zwiń dzieci"
                            expandTitle="Rozwiń dzieci"
                            stopPropagation
                        />
                    )}

                    <RowActionMenu
                        dataObject={sectionNode.dataItem}
                        isDeletable={!!sectionNode.isDeletable}
                        EditButtonComponent={sectionNode.EditButtonComponent}
                        rowActionMenuComponents={sectionNode.rowActionMenuComponents}
                        submenuActionMenuComponents={sectionNode.submenuActionMenuComponents}
                        handleEditObject={handleEditSection}
                        handleDeleteObject={handleDeleteSection}
                        shouldRetrieveDataBeforeEdit={sectionNode.shouldRetrieveDataBeforeEdit}
                        specialRetrieveActionRoute={sectionNode.specialRetrieveActionRoute}
                        layout="horizontal"
                        sectionRepository={sectionNode.repository}
                    />

                    {sectionNode.AddNewButtonComponent && (
                        <sectionNode.AddNewButtonComponent
                            modalProps={{
                                // Ten sam nagłówek może dodać węzeł lub liść. Strukturę zna źródło drzewa.
                                onAddNew: () => { void refreshSectionsAfterMutation(); },
                                contextData: sectionNode.dataItem,
                            }}
                        />
                    )}
                </div>
            )}
        </div>
    );
}

type SectionBodyProps<DataItemType extends RepositoryDataItem> = SectionProps<DataItemType> & {
    localExpandTrigger: ExpandTrigger;
};

// Jeśli karta (border), padding w body musi być dopasowany do stylistyki
function SectionBody<DataItemType extends RepositoryDataItem>({
    sectionNode,
    resulsetTableProps,
    onClick,
    localExpandTrigger,
}: SectionBodyProps<DataItemType>) {
    const hasCustomBorder = !!sectionNode.borderColor;

    // Wcięte są tylko sekcje zagnieżdżone, nie liście. Sekcja, która się nie zwija, sama odsuwa dzieci od nagłówka.
    const childrenClassName = hasCustomBorder ? undefined : `tw-pl-6${sectionNode.isInAccordion ? "" : " tw-mt-2"}`;

    return (
        <div className={hasCustomBorder ? "tw-px-4 tw-pb-4" : undefined}>
            {/* Liście (Tabela) - BEZ wcięcia (indentation), ale ewentualnie z paddingiem karty.*/}
            {sectionNode.leaves && (
                <div className="tw-mt-2">
                    <ResultSetTable<DataItemType>
                        {...resulsetTableProps}
                        filteredObjects={sectionNode.leaves}
                        parentSectionId={sectionNode.id}
                    />
                </div>
            )}
            {sectionNode.children.length > 0 && (
                <div className={childrenClassName}>
                    {sectionNode.children.map((childNode) => (
                        <Section<DataItemType>
                            key={childNode.id}
                            sectionNode={childNode}
                            resulsetTableProps={resulsetTableProps}
                            onClick={onClick}
                            childrenExpandTrigger={localExpandTrigger}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
