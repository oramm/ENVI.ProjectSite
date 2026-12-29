import React, { useCallback, useEffect, useState } from "react";
import { Card } from "../../../../View/ui";
import { ContractMeetingNoteData } from "../../../../../Typings/bussinesTypes";
import {
    GDDocFileIconLink,
    SpinnerBootstrap,
    MenuExpandIconButton,
} from "../../../../View/Resultsets/CommonComponents";
import { meetingNotesRepository } from "../../ContractsController";
import { MeetingNoteEditModalButton } from "../MeetingNotes/Modals/MeetingNoteEditModalButton";
import { GeneralDeleteModalButton } from "../../../../View/Modals/GeneralModalButtons";

interface MeetingNoteSectionProps {
    meetingId: number;
    repository?: typeof meetingNotesRepository;
    refreshToken?: number;
    onNoteStateChange?: (note: ContractMeetingNoteData | null) => void;
}

export default function MeetingNoteSection({
    meetingId,
    repository = meetingNotesRepository,
    refreshToken,
    onNoteStateChange,
}: MeetingNoteSectionProps) {
    const [note, setNote] = useState<ContractMeetingNoteData | null | undefined>(undefined);
    const [isMenuExpanded, setIsMenuExpanded] = useState(false);

    function toggleMenu() {
        setIsMenuExpanded((prev) => !prev);
    }

    const loadNote = useCallback(async () => {
        try {
            const items = await repository.loadItemsFromServerPOST([{ meetingId }]);
            const found = items.find((n: ContractMeetingNoteData) => n.meetingId === meetingId) ?? null;
            setNote(found);
            onNoteStateChange?.(found);
        } catch (error) {
            console.error("MeetingNoteSection: unable to load note", error);
            setNote(null);
            onNoteStateChange?.(null);
        }
    }, [meetingId, onNoteStateChange, repository]);

    useEffect(() => {
        loadNote();
    }, [loadNote, refreshToken]);

    useEffect(() => {
        if (note?.id) {
            repository.currentItems = [note];
        }
    }, [note, repository]);

    if (note === undefined) {
        return (
            <div className="tw-mt-4">
                <SpinnerBootstrap />
            </div>
        );
    }

    if (!note) {
        return (
            <div className="tw-mt-2 tw-text-ps-text-secondary">
                <small>Brak notatki</small>
            </div>
        );
    }

    const documentUrl = note._documentOpenUrl || note._documentEditUrl;

    return (
        <Card className="tw-mt-4 tw-mb-0 tw-shadow-ps-surface tw-border-ps-surface-muted tw-relative">
            <Card.Body className="tw-flex tw-items-center tw-justify-between tw-flex-wrap tw-gap-4">
                <div className="tw-flex tw-items-center tw-gap-4">
                    {documentUrl && (
                        <div className="tw-bg-ps-surface-subtle tw-p-2 tw-rounded-ps-md tw-flex tw-items-center tw-justify-center">
                            <GDDocFileIconLink folderUrl={documentUrl} layout="vertical" />
                        </div>
                    )}
                    <div>
                        <div className="tw-font-ps-bold tw-text-ps-xl tw-text-ps-text">{note.title || "Notatka ze spotkania"}</div>
                        {note.meetingDate && <div className="tw-text-ps-text-secondary tw-text-ps-sm">Data: {note.meetingDate}</div>}
                        {!note.meetingDate && <div className="tw-text-ps-text-secondary tw-text-ps-sm">Dokument powiązany ze spotkaniem</div>}
                    </div>
                </div>
                <div className="tw-flex tw-items-center tw-gap-2">
                    <div className="tw-flex tw-items-center tw-p-1 tw-rounded-ps-md transition-all">
                        <MenuExpandIconButton layout="horizontal" onClick={toggleMenu} />
                        {isMenuExpanded && (
                            <>
                                <div className="tw-border-0 tw-border-l-ps tw-border-solid tw-border-ps-border tw-mx-1" style={{ height: "20px" }}></div>
                                <MeetingNoteEditModalButton
                                    modalProps={{
                                        repository,
                                        onEdit: loadNote,
                                        initialData: note,
                                    }}
                                    buttonProps={{
                                        layout: "horizontal",
                                    }}
                                />
                                <GeneralDeleteModalButton<ContractMeetingNoteData>
                                    modalProps={{
                                        onDelete: () => {
                                            setNote(null);
                                            onNoteStateChange?.(null);
                                        },
                                        modalTitle: "Usuwanie notatki ze spotkania",
                                        initialData: note,
                                        repository,
                                    }}
                                    buttonProps={{
                                        layout: "horizontal",
                                    }}
                                />
                            </>
                        )}
                    </div>
                </div>
            </Card.Body>
        </Card>
    );
}
