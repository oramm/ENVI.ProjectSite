import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge, Card, ListGroup } from "../../ui";
import { DashboardCardProvider } from "./DashboardCardContext";
import { RepositoryDataItem } from "../../../../Typings/bussinesTypes";
import RepositoryReact from "../../../React/RepositoryReact";
import { SpecificEditModalButtonProps } from "../../Modals/ModalsTypes";
import ToolsDate from "../../../React/Tools/ToolsDate";
import { buildDetailsPath } from "../../../React/Tools/ToolsRouting";
import RowActionMenu from "./RowActionMenu";
import { SpinnerBootstrap } from "../CommonComponents";

export type DashboardCardProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    cardData: DashboardCardData<DataItemType>;
    dataLoaded: boolean;
    showTableHeader?: boolean;
    SectionSubtittle?: React.ComponentType<{ sectionData: DashboardCardSectionData }>;
    ListItem: React.ComponentType<{ object: DataItemType; onClick?: () => void }>;
    repository: RepositoryReact<DataItemType>;
    EditButtonComponent?: React.ComponentType<SpecificEditModalButtonProps<DataItemType>>;
    isDeletable?: boolean;
    detailsRoute?: string;
    getDetailsId?: (object: DataItemType) => number | string;
    initialObjects: DataItemType[];
    onRowClick?: (object: DataItemType) => void;
    externalUpdate?: number;
    shouldRetrieveDataBeforeEdit?: boolean;
    specialRetrieveActionRoute?: string;
    className?: string;
    headerRoute?: string;
    onEditComplete?: () => void;
    processEditedObject?: (object: any) => DataItemType;
};

export type DashboardCardData<DataItemType> = {
    header: {
        title: string;
        daysBeforeToday?: number;
        daysAfterToday?: number;
    };
    sections?: DashboardCardSectionData[];
    sectionAttributeName: keyof DataItemType;
};

export type DashboardCardSectionData = {
    icon: string;
    key: string;
    label: string;
};

export default function DashboardCard<DataItemType extends RepositoryDataItem>({
    cardData,
    dataLoaded,
    repository,
    SectionSubtittle,
    ListItem,
    EditButtonComponent,
    isDeletable = true,
    detailsRoute = "",
    getDetailsId,
    initialObjects,
    onRowClick,
    shouldRetrieveDataBeforeEdit = false,
    specialRetrieveActionRoute,
    className,
    headerRoute,
    onEditComplete,
    processEditedObject,
}: DashboardCardProps<DataItemType>) {
    const [expandedStatus, setExpandedStatus] = useState<Record<string, boolean>>({});
    const [activeRowId, setActiveRowId] = useState(0);
    const [objects, setObjects] = useState(initialObjects);

    const navigate = useNavigate();

    useEffect(() => {
        setObjects(initialObjects);
    }, [initialObjects]);

    const INITIAL_VISIBLE = 0;
    const dateFrom =
        cardData.header.daysBeforeToday !== undefined
            ? ToolsDate.addDays(new Date(), -cardData.header.daysBeforeToday).toISOString().slice(0, 10)
            : null;
    const dateTo =
        cardData.header.daysAfterToday !== undefined
            ? ToolsDate.addDays(new Date(), cardData.header.daysAfterToday).toISOString().slice(0, 10)
            : null;

    function handleEditObject(object: DataItemType) {
        const processedObject = processEditedObject ? processEditedObject(object) : object;
        setObjects(objects.map((o) => (o.id === object.id ? processedObject : o)));
    }

    function handleDeleteObject(objectId: number) {
        setObjects(objects.filter((o) => o.id !== objectId));
    }

    function handleToggle(sectionKey: string) {
        setExpandedStatus((prev) => ({
            ...prev,
            [sectionKey]: !prev[sectionKey],
        }));
    }

    function handleRowClick(id: number) {
        setActiveRowId(id);
        repository.addToCurrentItems(id);
        if (onRowClick) {
            onRowClick(repository.currentItems[0]);
        }
    }

    function handleRowDoubleClick(object: DataItemType) {
        const detailsId = getDetailsId ? getDetailsId(object) : object.id;
        if (!detailsRoute) return;
        const target = buildDetailsPath(detailsRoute, detailsId);
        if (target) navigate(target, { state: { repository } });
    }

    function handleHeaderClick() {
        if (headerRoute) navigate(headerRoute, { state: { repository } });
    }

    function renderCardTitle() {
        let dateRangeText = "";

        if (dateFrom && dateTo) {
            // Obie daty istnieją - pokaż zakres
            dateRangeText = `${ToolsDate.dateToDdMmm(dateFrom)} - ${ToolsDate.dateToDdMmm(dateTo)}`;
        } else if (dateFrom) {
            // Tylko data początkowa
            dateRangeText = `od ${ToolsDate.dateToDdMmm(dateFrom)}`;
        } else if (dateTo) {
            // Tylko data końcowa
            dateRangeText = `do ${ToolsDate.dateToDdMmm(dateTo)}`;
        }

        return (
            <div className="tw-flex tw-justify-between tw-items-center">
                <Card.Title className="tw-mb-0" onClick={() => handleHeaderClick()} style={{ cursor: "pointer" }}>
                    {cardData.header.title}
                </Card.Title>
                {dateRangeText && (
                    <span style={{ fontSize: "0.85em" }} className="tw-text-ps-text-secondary">
                        {dateRangeText}
                    </span>
                )}
            </div>
        );
    }

    function renderSection(params: {
        objectsInSection: DataItemType[];
        sectionData: DashboardCardSectionData;
        expanded: boolean;
    }) {
        const { objectsInSection, expanded, sectionData } = params;
        const visibleData = expanded ? objectsInSection : objectsInSection.slice(0, INITIAL_VISIBLE);
        return (
            <ListGroup.Item key={sectionData.key} className="tw-p-0 tw-border-0">
                <div
                    className={`ui-list-group-action${expanded ? " tw-bg-ps-surface-selected" : ""}`}
                    style={{ cursor: "pointer", display: "flex", flexDirection: "column" }}
                    onClick={() => handleToggle(sectionData.key)}
                >
                    {/* Pierwszy wiersz - główny */}
                    <div className="tw-flex tw-items-center tw-justify-between tw-w-full">
                        <span className="tw-flex tw-items-center tw-grow">
                            <span style={{ fontSize: 14, width: 14 }}>{sectionData.icon}</span>
                            <span className="tw-ml-2 tw-font-ps-semibold">{sectionData.label || sectionData.key}</span>
                        </span>
                        <span className="tw-flex tw-items-center">
                            <Badge bg="light" text="dark">
                                {objectsInSection.length}
                            </Badge>
                            <span className="tw-text-ps-text-secondary tw-text-ps-sm tw-ml-2" style={{ fontSize: "0.9em" }}>
                                {expanded ? "▼" : "▸"}
                            </span>
                        </span>
                    </div>
                    {/* Drugi wiersz - subtytuł */}
                    {SectionSubtittle && (
                        <div className="tw-ml-6 tw-pt-1 tw-text-ps-sm tw-text-ps-text-secondary">
                            <SectionSubtittle sectionData={sectionData} />
                        </div>
                    )}
                </div>

                <ul className="tw-pl-6 tw-mt-2 tw-mb-2" style={{ listStyleType: "none" }}>
                    {visibleData.map((object) => renderListItem(object))}
                </ul>
            </ListGroup.Item>
        );
    }

    function renderListItem(object: DataItemType) {
        const isActive = object.id === activeRowId;

        return (
            <li
                key={object.id}
                onClick={() => handleRowClick(object.id)}
                onDoubleClick={() => handleRowDoubleClick(object)}
                className={`tw-mb-2 tw-flex tw-items-center${isActive ? " tw-bg-ps-surface-selected" : ""}`}
                style={{ justifyContent: "space-between" }}
            >
                <ListItem object={object} />
                {isActive && (
                    <span className="tw-ml-2 tw-flex tw-justify-end tw-grow" style={{ minWidth: 0 }}>
                        <RowActionMenu
                            dataObject={object}
                            handleEditObject={handleEditObject}
                            EditButtonComponent={EditButtonComponent}
                            handleDeleteObject={handleDeleteObject}
                            isDeletable={isDeletable}
                            layout="horizontal"
                        />
                    </span>
                )}
            </li>
        );
    }

    if (!dataLoaded) {
        return (
            <Card className={className}>
                <Card.Body>
                    <Card.Title>{cardData.header.title}</Card.Title>
                    <SpinnerBootstrap />
                </Card.Body>
            </Card>
        );
    }

    if (!cardData.sections?.length) {
        return (
            <Card className={className}>
                <Card.Body>
                    <Card.Title>{cardData.header.title}</Card.Title>
                    <div className="tw-text-ps-text-secondary">Brak danych do wyświetlenia.</div>
                </Card.Body>
            </Card>
        );
    }

    return (
        <DashboardCardProvider<DataItemType>
            objects={objects}
            cardData={cardData}
            activeRowId={activeRowId}
            repository={repository}
            handleEditObject={handleEditObject}
            handleDeleteObject={handleDeleteObject}
            setObjects={setObjects}
            selectedObjectRoute={detailsRoute}
            EditButtonComponent={EditButtonComponent}
            isDeletable={isDeletable}
            shouldRetrieveDataBeforeEdit={shouldRetrieveDataBeforeEdit}
            specialRetrieveActionRoute={specialRetrieveActionRoute}
        >
            <Card className={className}>
                <Card.Body>
                    {renderCardTitle()}
                    <ListGroup variant="flush" className="tw-mt-4">
                        {cardData.sections!.map((sectionData) => {
                            const objectsInSection = objects.filter(
                                (object) => sectionData.key === object[cardData.sectionAttributeName]
                            );
                            if (objectsInSection.length === 0) return null;
                            return renderSection({
                                objectsInSection,
                                sectionData,
                                expanded: expandedStatus[sectionData.key] || false,
                            });
                        })}
                    </ListGroup>
                </Card.Body>
            </Card>
        </DashboardCardProvider>
    );
}
