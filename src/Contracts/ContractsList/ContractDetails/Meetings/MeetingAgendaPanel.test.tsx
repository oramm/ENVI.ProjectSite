import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { meetingArrangementsRepository } from "../../ContractsController";
import { MeetingArrangementData, MeetingData } from "../../../../../Typings/bussinesTypes";
import MeetingAgendaPanel from "./MeetingAgendaPanel";

const hoisted = vi.hoisted(() => ({
    arrangementItems: [] as MeetingArrangementData[],
    noteExists: false,
    mockLoadArrangements: vi.fn(),
}));

vi.mock("../../ContractsController", () => ({
    meetingArrangementsRepository: {
        items: [] as MeetingArrangementData[],
        loadItemsFromServerPOST: (...args: any[]) => hoisted.mockLoadArrangements(...args),
    },
    meetingNotesRepository: {
        loadItemsFromServerPOST: vi.fn(),
        addNewItem: vi.fn(),
    },
}));

vi.mock("../ContractDetailsContext", () => ({
    useContractDetails: () => ({
        contract: { id: 321 },
    }),
}));

vi.mock("./Modals/MeetingArrangementModalButtons", () => ({
    MeetingArrangementAddNewModalButton: () => null,
    MeetingArrangementEditModalButton: () => null,
}));

vi.mock("../../../../View/Resultsets/FilterableTable/FilterableTable", () => ({
    default: ({ initialObjects, tableStructure }: any) => (
        <div data-testid="filterable-table-mock">
            {initialObjects[0]?.name}
            {initialObjects[0] && tableStructure.find((column: any) => column.header === "Status").renderTdBody(initialObjects[0])}
        </div>
    ),
}));

vi.mock("./MeetingNoteSection", () => ({
    default: ({
        onNoteStateChange,
    }: {
        onNoteStateChange?: (note: { id?: number } | null) => void;
    }) => {
        React.useEffect(() => {
            onNoteStateChange?.(hoisted.noteExists ? { id: 1 } : null);
        }, [onNoteStateChange]);

        return <div data-testid="meeting-note-section-mock" />;
    },
}));

vi.mock("../../../../View/Resultsets/CommonComponents", () => ({
    SpinnerBootstrap: () => <div data-testid="spinner" />,
}));

describe("MeetingAgendaPanel", () => {
    const meeting: MeetingData = {
        id: 44,
        name: "Spotkanie koordynacyjne",
        date: "2026-03-13",
    };

    beforeEach(() => {
        hoisted.arrangementItems = [
            {
                id: 1,
                meetingId: 44,
                name: "Punkt 1",
                status: "PLANNED",
            },
        ];
        hoisted.noteExists = false;
        hoisted.mockLoadArrangements.mockReset();
        hoisted.mockLoadArrangements.mockImplementation(async () => hoisted.arrangementItems);
    });

    afterEach(() => { vi.unstubAllGlobals(); });

    it("spóźniony zapis statusu A nie odświeża A po załadowaniu agendy B", async () => {
        let finish!: () => void;
        vi.stubGlobal("fetch", vi.fn(() => new Promise(resolve => {
            finish = () => resolve({ ok: true });
        })));
        const { rerender } = render(<MeetingAgendaPanel meeting={meeting} />);
        fireEvent.click(await screen.findByTitle("Zmień na: Omówiony"));
        const agendaB = [{ id: 2, meetingId: 45, name: "Punkt 2", status: "PLANNED" }];
        hoisted.mockLoadArrangements.mockResolvedValueOnce(agendaB);
        rerender(<MeetingAgendaPanel meeting={{ ...meeting, id: 45 }} />);
        await screen.findByText("Punkt 2");
        expect(meetingArrangementsRepository.items).toEqual(agendaB);
        await act(async () => finish());
        expect(meetingArrangementsRepository.items).toEqual(agendaB);
        expect(hoisted.mockLoadArrangements).toHaveBeenCalledTimes(2);
        expect(screen.getByText("Punkt 2")).toBeInTheDocument();
    });

    it("po zmianie spotkania ignoruje spóźnioną agendę", async () => {
        let finish!: () => void;
        hoisted.mockLoadArrangements.mockImplementationOnce(() => new Promise(resolve => {
            finish = () => resolve(hoisted.arrangementItems);
        })).mockResolvedValueOnce([{ id: 2, meetingId: 45, name: "Punkt 2" }]);
        const { rerender } = render(<MeetingAgendaPanel meeting={meeting} />);
        rerender(<MeetingAgendaPanel meeting={{ ...meeting, id: 45 }} />);
        await screen.findByText("Punkt 2");
        await act(async () => finish());
        expect(screen.getByText("Punkt 2")).toBeInTheDocument();
        rerender(<MeetingAgendaPanel meeting={meeting} />);
        expect(screen.queryByText("Punkt 2")).toBeNull();
    });

    it("renders generate button when no note exists for the meeting", async () => {
        render(<MeetingAgendaPanel meeting={meeting} />);

        await waitFor(() => {
            expect(screen.getByRole("button", { name: "Generuj notatkę ze spotkania" })).toBeInTheDocument();
        });
    });

    it("does not render generate button when note already exists for the meeting", async () => {
        hoisted.noteExists = true;

        render(<MeetingAgendaPanel meeting={meeting} />);

        await waitFor(() => {
            expect(screen.getByTestId("meeting-note-section-mock")).toBeInTheDocument();
        });

        expect(screen.queryByRole("button", { name: "Generuj notatkę ze spotkania" })).not.toBeInTheDocument();
    });
});
