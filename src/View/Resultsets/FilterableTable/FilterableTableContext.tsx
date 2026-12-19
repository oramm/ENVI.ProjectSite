import type { PsAppearance } from "../../psAppearance";
import React, { createContext } from "react";
import { RepositoryDataItem } from "../../../../Typings/bussinesTypes";
import RepositoryReact from "../../../React/RepositoryReact";
import { SpecificEditModalButtonProps } from "../../Modals/ModalsTypes";
import { RowActionMenuItemProps, RowStructure } from "./FilterableTableTypes";
import { SectionsFilterHandlers, SnapshotMode } from "./FilterableTableTypes";
import { SectionNode } from "./Section";

type FilterableTableContextProps<DataItemType extends RepositoryDataItem> = {
    appearance?: PsAppearance;
    id: string;
    objects: DataItemType[];
    dataRevision?: number;
    repository: RepositoryReact<DataItemType>;
    sections: SectionNode<DataItemType>[];
    tableStructure: RowStructure<DataItemType>[];
    handleAddObject: (object: DataItemType) => void;
    handleEditObject: (object: DataItemType) => void;
    handleCopyObject: (object: DataItemType) => void;
    handleDeleteObject: (objectId: number) => void;
    setObjects: React.Dispatch<React.SetStateAction<DataItemType[]>>;
    handleAddSection: (sectionObject: RepositoryDataItem) => void;
    handleEditSection: (sectionObject: RepositoryDataItem) => void;
    handleDeleteSection: (sectionObjectId: number) => void;
    refreshSectionsAfterMutation: () => Promise<boolean>;
    setSections: (sections: SectionNode<DataItemType>[]) => void;
    selectedObjectRoute: string;
    activeRowId: number;
    activeSectionId: string;
    /** ID sekcji z widocznym Action Menu (tylko jedna naraz) */
    editingSectionId: string;
    /** Zbiór ID sekcji na ścieżce od korzenia do aktywnej (dla podświetlenia tła) */
    activePathSet: Set<string>;
    EditButtonComponent?: React.ComponentType<SpecificEditModalButtonProps<DataItemType>>;
    RowActionMenuComponents?: React.ComponentType<RowActionMenuItemProps<DataItemType>>[];
    isDeletable: boolean | ((item: DataItemType) => boolean);
    isCopyable: boolean;
    externalUpdate: number;
    shouldRetrieveDataBeforeEdit?: boolean;
    specialRetrieveActionRoute?: string;
    globalExpandTrigger?: { action: "COLLAPSE" | "EXPAND"; id: number } | null;

    snapshotMode?: SnapshotMode;
    sectionsFilterHandlers?: SectionsFilterHandlers<DataItemType>;
};

export const FilterableTableContext = createContext<FilterableTableContextProps<RepositoryDataItem>>({
    id: "",
    objects: [],
    sections: [],
    repository: {} as RepositoryReact<RepositoryDataItem>,
    tableStructure: [],
    handleAddObject: () => {},
    handleEditObject: () => {},
    handleCopyObject: () => {},
    handleDeleteObject: () => {},
    setObjects: () => {},
    handleAddSection: () => {},
    handleEditSection: () => {},
    handleDeleteSection: () => {},
    refreshSectionsAfterMutation: async () => false,
    setSections: () => {},
    selectedObjectRoute: "",
    activeRowId: 0,
    activeSectionId: "",
    editingSectionId: "",
    activePathSet: new Set<string>(),
    EditButtonComponent: undefined,
    RowActionMenuComponents: undefined,
    isDeletable: true,
    isCopyable: false,
    externalUpdate: 0,
    shouldRetrieveDataBeforeEdit: false,
    specialRetrieveActionRoute: undefined,
    globalExpandTrigger: null,

    snapshotMode: "criteria+objects",
    sectionsFilterHandlers: undefined,
});

export function FilterableTableProvider<Item extends RepositoryDataItem>({
    id,
    objects,
    dataRevision,
    setObjects,
    repository,
    handleAddObject,
    handleEditObject,
    handleDeleteObject,
    sections,
    setSections,
    handleAddSection,
    handleEditSection,
    handleCopyObject,
    handleDeleteSection,
    refreshSectionsAfterMutation,
    tableStructure,
    selectedObjectRoute,
    activeRowId,
    activeSectionId,
    editingSectionId,
    activePathSet,
    EditButtonComponent,
    RowActionMenuComponents,
    isDeletable = true,
    appearance,
    isCopyable = false,
    externalUpdate,
    shouldRetrieveDataBeforeEdit = false,
    specialRetrieveActionRoute,
    globalExpandTrigger,
    snapshotMode,
    sectionsFilterHandlers,
    children,
}: React.PropsWithChildren<FilterableTableContextProps<Item>>) {
    const FilterableTableContextGeneric = FilterableTableContext as unknown as React.Context<
        FilterableTableContextProps<Item>
    >;

    return (
        <FilterableTableContextGeneric.Provider
            value={{
                id,
                objects,
                dataRevision,
                setObjects: setObjects as React.Dispatch<React.SetStateAction<Item[]>>,
                repository,
                sections,
                setSections,
                handleAddSection,
                handleEditSection,
                handleDeleteSection,
                refreshSectionsAfterMutation,
                tableStructure,
                handleAddObject,
                handleEditObject,
                handleCopyObject,
                handleDeleteObject,
                selectedObjectRoute,
                activeRowId,
                activeSectionId,
                editingSectionId,
                activePathSet,
                EditButtonComponent,
                RowActionMenuComponents,
                isDeletable,
                appearance,
                isCopyable,
                externalUpdate,
                shouldRetrieveDataBeforeEdit,
                specialRetrieveActionRoute,
                globalExpandTrigger,
                snapshotMode,
                sectionsFilterHandlers,
            }}
        >
            {children}
        </FilterableTableContextGeneric.Provider>
    );
}

export function useFilterableTableContext<Item extends RepositoryDataItem>() {
    const context = React.useContext<FilterableTableContextProps<Item>>(
        FilterableTableContext as unknown as React.Context<FilterableTableContextProps<Item>>
    );
    if (!context) {
        throw new Error("useMyContext must be used under MyContextProvider");
    }
    return context;
}

type RowConfig<Item extends RepositoryDataItem> = Pick<FilterableTableContextProps<Item>,
    "repository" | "tableStructure" | "selectedObjectRoute" | "EditButtonComponent" |
    "appearance" | "RowActionMenuComponents" | "isDeletable" | "isCopyable" | "shouldRetrieveDataBeforeEdit" |
    "specialRetrieveActionRoute">;
type RowActions<Item extends RepositoryDataItem> = Pick<FilterableTableContextProps<Item>,
    "handleEditObject" | "handleCopyObject" | "handleDeleteObject">;

const Config = createContext<RowConfig<RepositoryDataItem> | null>(null);
const Actions = createContext<RowActions<RepositoryDataItem> | null>(null);

// Granica zgodności także dla bezpośredniego FilterableTableContext.Provider.
// Tylko adapter i kontener wyników śledzą wybór, komórki dostają operacje.
export function RowProviders({ children }: React.PropsWithChildren) {
    const { repository, tableStructure, selectedObjectRoute, EditButtonComponent, RowActionMenuComponents,
        appearance, isDeletable, isCopyable, shouldRetrieveDataBeforeEdit, specialRetrieveActionRoute,
        handleEditObject, handleCopyObject, handleDeleteObject } = useFilterableTableContext();
    const config = React.useMemo(() => ({
        repository, tableStructure, selectedObjectRoute, EditButtonComponent, RowActionMenuComponents,
        appearance, isDeletable, isCopyable, shouldRetrieveDataBeforeEdit, specialRetrieveActionRoute,
    }), [repository, tableStructure, selectedObjectRoute, EditButtonComponent, RowActionMenuComponents,
        appearance, isDeletable, isCopyable, shouldRetrieveDataBeforeEdit, specialRetrieveActionRoute]);
    const actions = React.useMemo(() => ({
        handleEditObject, handleCopyObject, handleDeleteObject,
    }), [handleEditObject, handleCopyObject, handleDeleteObject]);
    return <Config.Provider value={config}><Actions.Provider value={actions}>{children}</Actions.Provider></Config.Provider>;
}

export function useRowConfig<Item extends RepositoryDataItem>() {
    return React.useContext(Config) as unknown as RowConfig<Item>;
}

export function useRowActions<Item extends RepositoryDataItem>() {
    return React.useContext(Actions) as RowActions<Item>;
}
