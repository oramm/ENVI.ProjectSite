import { useLatestRequest } from "../../../../React/useLatestRequest";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Badge, Button, Card } from "react-bootstrap";
import RepositoryReact from "../../../../React/RepositoryReact";
import MainSetup from "../../../../React/MainSetupReact";
import { ContractMeetingNoteData, MeetingArrangementData, MeetingArrangementStatus, MeetingData } from "../../../../../Typings/bussinesTypes";
import { SpinnerBootstrap } from "../../../../View/Resultsets/CommonComponents";
import FilterableTable from "../../../../View/Resultsets/FilterableTable/FilterableTable";
import { meetingArrangementsRepository, meetingNotesRepository } from "../../ContractsController";
import {
    MeetingArrangementAddNewModalButton,
    MeetingArrangementEditModalButton,
} from "./Modals/MeetingArrangementModalButtons";
import { useContractDetails } from "../ContractDetailsContext";
import MeetingNoteSection from "./MeetingNoteSection";

const STATUS_LABELS: Record<MeetingArrangementStatus, string> = {
    PLANNED: "Planowany",
    DISCUSSED: "Omówiony",
    CLOSED: "Zamknięty",
};

const STATUS_VARIANTS: Record<MeetingArrangementStatus, string> = {
    PLANNED: "secondary",
    DISCUSSED: "primary",
    CLOSED: "success",
};

const NEXT_STATUS: Partial<Record<MeetingArrangementStatus, MeetingArrangementStatus>> = {
    PLANNED: "DISCUSSED",
    DISCUSSED: "CLOSED",
};

function StatusBadge({ status }: { status: MeetingArrangementStatus }) {
    return <Badge bg={STATUS_VARIANTS[status] || "secondary"}>{STATUS_LABELS[status] || status}</Badge>;
}

interface MeetingAgendaPanelProps {
    meeting: MeetingData;
}

export default function MeetingAgendaPanel({ meeting }: MeetingAgendaPanelProps) {
    return <MeetingAgenda key={meeting.id} meeting={meeting} />;
}

// Notatka należy do jednej otwartej agendy. Nie nadpisuj pamięci rejestru notatek.
class AgendaNotes extends RepositoryReact<ContractMeetingNoteData> {
    override saveToSessionStorage() {}
}

function MeetingAgenda({ meeting }: MeetingAgendaPanelProps) {
    const begin = useLatestRequest();
    const beginGeneration = useLatestRequest();
    const [notes] = useState(() => new AgendaNotes(meetingNotesRepository));
    const { contract } = useContractDetails();
    const [arrangements, setArrangements] = useState<MeetingArrangementData[] | undefined>(undefined);
    const [arrangementsRefreshToken, setArrangementsRefreshToken] = useState(0);
    const [noteRefreshToken, setNoteRefreshToken] = useState(0);
    const [isGenerating, setIsGenerating] = useState(false);
    const [noteExists, setNoteExists] = useState<boolean | undefined>(undefined);
    const handleNoteStateChange = useCallback(
        (note: ContractMeetingNoteData | null) => {
            setNoteExists(Boolean(note?.id));
        },
        []
    );

    const loadArrangements = useCallback(async () => {
        if (!meeting?.id) return;
        const current = begin();
        if (!current()) return;
        try {
            const loadedItems: MeetingArrangementData[] = await meetingArrangementsRepository.loadItemsFromServerPOST([
                { meetingId: meeting.id },
            ], undefined, { current });
            if (!current()) return;

            // Defensive guard: keep only rows that belong to the currently opened meeting.
            const filteredItems = loadedItems.filter((item: MeetingArrangementData) => item.meetingId === meeting.id);
            if (filteredItems.length !== loadedItems.length) {
                console.warn("MeetingAgendaPanel: received arrangements from other meetings", {
                    selectedMeetingId: meeting.id,
                    loadedCount: loadedItems.length,
                    filteredCount: filteredItems.length,
                });
            }

            meetingArrangementsRepository.items = filteredItems;
            setArrangements([...filteredItems]);
            setArrangementsRefreshToken((prev) => prev + 1);
        } catch (error) {
            if (!current()) return;
            console.error("MeetingAgendaPanel: unable to load arrangements", error);
            setArrangements([]);
        }
    }, [meeting?.id, begin]);

    useEffect(() => {
        loadArrangements();
    }, [loadArrangements]);

    useEffect(() => {
        setNoteExists(undefined);
    }, [meeting?.id]);

    async function handleStatusChange(arrangement: MeetingArrangementData) {
        const nextStatus = NEXT_STATUS[arrangement.status];
        if (!nextStatus) return;

        try {
            const response = await fetch(`${MainSetup.serverUrl}meetingArrangement/${arrangement.id}/status`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ status: nextStatus }),
            });
            if (!response.ok) throw new Error("Status change failed");
            await loadArrangements();
        } catch (error) {
            console.error("MeetingAgendaPanel: status change failed", error);
            alert("Nie udało się zmienić statusu");
        }
    }

    async function handleGenerateNote() {
        if (!contract?.id || !meeting?.id || !arrangements?.length) return;
        const current = beginGeneration();
        setIsGenerating(true);
        try {
            const existingNotes = await notes.fetchItemsFromServerPOST([
                { meetingId: meeting.id },
            ]);
            if (!current()) return;
            if (existingNotes.length > 0) {
                setNoteExists(true);
                alert("Notatka dla tego spotkania już istnieje");
                return;
            }
            await notes.addNewItem({
                contractId: contract.id,
                meetingId: meeting.id,
                title: meeting.name,
                meetingDate: meeting.date,
            });
            if (!current()) return;
            setNoteExists(true);
            setNoteRefreshToken((prev) => prev + 1);
        } catch (error) {
            if (!current()) return;
            console.error("MeetingAgendaPanel: note generation failed", error);
            alert("Nie udało się wygenerować notatki");
        } finally {
            if (current()) setIsGenerating(false);
        }
    }

    // Wrapper for add button that injects meetingId as contextData
    const ArrangementAddButton = useMemo(() => {
        return function WrappedAddButton(props: any) {
            return <MeetingArrangementAddNewModalButton {...props} contextData={meeting.id} />;
        };
    }, [meeting.id]);

    if (arrangements === undefined) {
        return (
            <div>
                Ładowanie agendy... <SpinnerBootstrap />
            </div>
        );
    }

    return (
        <Card className="shadow-sm border bg-white w-100">
            <Card.Header className="bg-white border-bottom px-4 py-3">
                <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap">
                    <div>
                        <div className="small text-uppercase text-primary fw-semibold mb-1">Szczegóły spotkania</div>
                        <div className="fw-semibold fs-5">{meeting.name}</div>
                        <div className="text-muted">{meeting.date}</div>
                    </div>
                </div>
            </Card.Header>
            <Card.Body className="p-4">
                <FilterableTable<MeetingArrangementData>
                    id="meetingArrangements"
                    snapshotScope={String(meeting.id)}
                    title="Agenda spotkania" embedded
                    initialObjects={arrangements}
                    repository={meetingArrangementsRepository}
                    AddNewButtonComponents={[ArrangementAddButton]}
                    EditButtonComponent={MeetingArrangementEditModalButton}
                    isDeletable={true}
                    showTableHeader={false}
                    tableStructure={[
                        {
                            header: "Sprawa",
                            renderTdBody: (item: MeetingArrangementData) => (
                                <>
                                    {item._case?._type?.folderNumber && (
                                        <span className="text-muted me-1">{item._case._type.folderNumber}</span>
                                    )}
                                    {item._case?.name || item.name || "—"}
                                </>
                            ),
                        },
                        {
                            header: "Opis",
                            objectAttributeToShow: "description",
                        },
                        {
                            header: "Status",
                            renderTdBody: (item: MeetingArrangementData) => (
                                <div className="d-flex align-items-center gap-2">
                                    <StatusBadge status={item.status} />
                                    {NEXT_STATUS[item.status] && (
                                        <Button
                                            size="sm"
                                            variant="outline-primary"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleStatusChange(item);
                                            }}
                                            title={`Zmień na: ${STATUS_LABELS[NEXT_STATUS[item.status]!]}`}
                                        >
                                            ▶
                                        </Button>
                                    )}
                                </div>
                            ),
                        },
                    ]}
                    externalUpdate={arrangementsRefreshToken}
                />
                {noteExists === false && (
                    <div className="mt-3">
                        <Button
                            variant="outline-primary"
                            disabled={!arrangements.length || isGenerating}
                            onClick={handleGenerateNote}
                        >
                            {isGenerating ? (
                                <>
                                    Generowanie... <SpinnerBootstrap />
                                </>
                            ) : (
                                "Generuj notatkę ze spotkania"
                            )}
                        </Button>
                    </div>
                )}
                {contract?.id && meeting?.id && (
                    <MeetingNoteSection
                        meetingId={meeting.id}
                        repository={notes}
                        refreshToken={noteRefreshToken}
                        onNoteStateChange={handleNoteStateChange}
                    />
                )}
            </Card.Body>
        </Card>
    );
}
