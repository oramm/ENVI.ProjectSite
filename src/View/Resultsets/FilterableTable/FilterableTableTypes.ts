import type { PsAppearance } from "../../psAppearance";
import { FieldValues } from "react-hook-form";
import type { IncrementalOptions } from "./IncrementalRows";
import { RepositoryDataItem } from "../../../../Typings/bussinesTypes";
import RepositoryReact from "../../../React/RepositoryReact";
import { SpecificAddNewModalButtonProps, SpecificEditModalButtonProps } from "../../Modals/ModalsTypes";
import { SectionNode } from "./Section";
import * as yup from "yup";

export type SnapshotMode = "criteria+objects" | "criteria-only";

/** props komponentu akcji wiersza renderowanego w RowActionMenu (obok ikony edycji) */
export type RowActionMenuItemProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    appearance?: PsAppearance;
    dataObject: DataItemType;
    layout: "vertical" | "horizontal";
};

export type SectionsFilterHandlers<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    refreshRef?: React.Ref<() => Promise<boolean>>;
    onSubmitSections: (criteria: FieldValues, current: () => boolean) => Promise<SectionNode<DataItemType>[]>;
    onResetSections: () => SectionNode<DataItemType>[];
    onRefreshSections?: (criteria: FieldValues, current: () => boolean) => Promise<SectionNode<DataItemType>[]>;
};

/** Brak item oznacza usunięcie, brak sectionType oznacza liść. */
export type TreeChange = { added: RepositoryDataItem } | { id: number; sectionType?: string; item?: RepositoryDataItem };

export type FilterableTableProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    appearance?: PsAppearance;
    id: string;
    /** Rozróżnia ekrany korzystające z tego samego id i repozytorium. */
    snapshotScope?: string;
    paginated?: boolean;
    /** Lista płaska z rekordami różnych typów, dla których id nie jest unikatowe. */
    rowKey?: (item: DataItemType) => string;
    title?: string;
    showTableHeader?: boolean;
    emptyTreeContent?: React.ReactNode;
    /** true dopiero po odczycie aktualnego drzewa zarządzanego przez rodzica. */
    onInvalidateSections?: (change?: TreeChange) => Promise<boolean>;
    initialSections?: SectionNode<DataItemType>[];
    tableStructure: RowStructure<DataItemType>[];
    repository: RepositoryReact<DataItemType>;
    AddNewButtonComponents?: React.ComponentType<SpecificAddNewModalButtonProps<DataItemType>>[];
    EditButtonComponent?: React.ComponentType<SpecificEditModalButtonProps<DataItemType>>;
    /** dodatkowe akcje wiersza (ikony) renderowane w RowActionMenu — np. "Odpowiedz" na liście pism */
    RowActionMenuComponents?: React.ComponentType<RowActionMenuItemProps<DataItemType>>[];
    isDeletable?: boolean | ((item: DataItemType) => boolean);
    isCopyable?: boolean;
    FilterBodyComponent?: React.ComponentType<FilterBodyProps>;
    selectedObjectRoute?: string;
    initialObjects?: DataItemType[];
    onRowClick?: (object: DataItemType) => void;
    externalUpdate?: number;
    /** Zmiana sygnału ponawia ostatnie zastosowane wyszukiwanie bez resetu pól filtra. */
    refreshToken?: number;
    /** Włącza montowanie porcjami. Zależności wierszy pobieramy dla całego wyniku. */
    onRowsChange?: (rows: DataItemType[]) => void;
    incrementalRows?: Pick<IncrementalOptions<DataItemType>, "prepare">;
    shouldRetrieveDataBeforeEdit?: boolean;
    specialRetrieveActionRoute?: string;
    fixedCriteria?: FieldValues;
    /** Wartości przywracane przez "Wyczyść" zamiast pustych — np. domyślny status "aktywny". */
    resetCriteria?: FieldValues;
    autoSearchOnReset?: boolean;
    /** Lista ładuje się sama po wejściu - użytkownik nie musi klikać „Szukaj”. */
    searchOnMount?: boolean;

    snapshotMode?: SnapshotMode;
    sectionsFilterHandlers?: SectionsFilterHandlers<DataItemType>;
};

export type FilterableTableSnapShot<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    criteria: FieldValues;
    scope?: string;
    storedObjects?: DataItemType[];
    /** Ostatnio kliknięty wiersz - po powrocie ze szczegółów widać, gdzie się było. */
    activeRowId?: number | string;
    /** Kontekst wystąpienia wiersza w drzewie sekcji. */
    activeRowSectionId?: string;
};

export type FilterPanelProps<T extends RepositoryDataItem = RepositoryDataItem> = {
    requests?: { sequence: number; dataVersion: number; stopSpinner: () => void };
    onSearchPending?: (pending: boolean) => void;
    scope?: string;
    initialCriteria?: FieldValues;
    refresh?: { token: number; criteria: FieldValues };
    saveSnapshot?: (snapshot: FilterableTableSnapShot<T>, result?: T[], cache?: boolean) => FilterableTableSnapShot<T>;
    FilterBodyComponent: React.ComponentType<FilterBodyProps>;
    repository: RepositoryReact<T>;
    validationSchema?: yup.ObjectSchema<any> | undefined;
    fixedCriteria?: FieldValues;
    resetCriteria?: FieldValues;
    autoSearchOnReset?: boolean;
    searchOnMount?: boolean;
};

export type FilterBodyProps = {};

export type RowStructure<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    /** Nieinteraktywny znacznik w pierwszej kolumnie zastępuje napis Wybierz. */
    selectionIcon?: boolean;
    selectionAction?: (item: DataItemType) => { label: string; content: React.ReactNode };
    header?: string;
    objectAttributeToShow?: keyof DataItemType;
    colMd?: number; // Added for column width in medium screens
    colSm?: number; // Added for column width in small screens
    colLg?: number; // Added for column width in large screens
    renderTdBody?: (dataItem: DataItemType, isActive?: boolean) => JSX.Element;
    renderThBody?: () => JSX.Element;
    submenuItems?: React.ComponentType<SpecificEditModalButtonProps<DataItemType>>[];
};
