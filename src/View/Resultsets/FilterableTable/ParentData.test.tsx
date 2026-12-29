import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import PersonProfilePage from "../../../Persons/PersonProfile/PersonProfilePage";
import MeetingAgendaPanel from "../../../Contracts/ContractsList/ContractDetails/Meetings/MeetingAgendaPanel";
import { meetingArrangementsRepository } from "../../../Contracts/ContractsList/ContractsController";
import { isolateRepositories } from "./tests/table";

vi.mock("../../../Persons/personsV2Helpers", () => ({ fetchPersonProfileV2: async () => null }));
vi.mock("../../../Persons/PersonProfile/PublicProfileSubmission/personPublicProfileSubmissionReviewApi",
    () => ({ searchSubmissions: async () => [] }));
vi.mock("../../../Persons/PersonProfile/Import/ProfileImportModal", () => ({
    default: ({ onImportDone }: { onImportDone: () => void }) => <button onClick={onImportDone}>Po imporcie</button>,
}));

const fullWrites: string[] = [];
beforeEach(() => {
    sessionStorage.clear();
    fullWrites.length = 0;
    const storage = sessionStorage;
    vi.stubGlobal("sessionStorage", {
        getItem: storage.getItem.bind(storage),
        setItem(key: string, value: string) {
            if (key.startsWith("filtersableTableSnapshot_") && JSON.parse(value).storedObjects) {
                fullWrites.push(key);
                throw new DOMException("Limit", "QuotaExceededError");
            }
            storage.setItem(key, value);
        },
    });
    return isolateRepositories(meetingArrangementsRepository);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); });

it.each(["profil", "agenda"])("wyniki rodzica nie zajmują pamięci snapshotu – %s", async mode => {
    const profile = mode === "profil";
    let version = 1;
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async url => {
        if (url.endsWith("/skills/search")) return [{ id: 1, _skill: { name: "Skill " + version } }];
        if (url.endsWith("/educations/search")) return [{ id: 1, schoolName: "Szkoła " + version }];
        if (url.endsWith("/experiences/search")) return [{ id: 1, organizationName: "Firma " + version }];
        return [{ id: 1, meetingId: 7, status: "PLANNED", name: "Punkt " + version }];
    });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const show = () => render(<MemoryRouter initialEntries={["/7"]}>
        <Routes><Route path="/:id" element={profile ? <PersonProfilePage />
            : <MeetingAgendaPanel meeting={{ id: 7, name: "Spotkanie", date: "2026-03-13" }} />} /></Routes>
    </MemoryRouter>);
    const labels = profile ? ["Skill", "Szkoła", "Firma"] : ["Punkt"];
    const view = show();
    for (const label of labels) fireEvent.click(await screen.findByText(label + " 1"));
    version++;
    fireEvent.click(profile ? screen.getByText("Po imporcie") : screen.getByTitle("Zmień na: Omówiony"));
    for (const label of labels) expect((await screen.findByText(label + " 2")).closest(".ui-row")).toHaveClass("tw-bg-ps-surface-selected");
    view.unmount();
    version++;
    show();
    for (const label of labels) expect((await screen.findByText(label + " 3")).closest(".ui-row")).toHaveClass("tw-bg-ps-surface-selected");
    expect(fullWrites).toEqual([]);
});
