import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MainSetup from "../../../React/MainSetupReact";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import { isolateRepositories } from "./tests/table";
import TasksGlobal from "../../../TasksGlobal/TasksGlobal";
import { contractsWithChildrenRepository, tasksGlobalRepository } from "../../../TasksGlobal/TasksGlobalController";
import MyTasksTab from "../../../Scrumboard/MyTasks/MyTasksTab";
import { scrumMyTasksRepository } from "../../../Scrumboard/ScrumboardController";

vi.mock("../../../Mailboxes/MailboxStatus", () => ({ MailboxesSection: () => null, useMailboxConfirmation: () => ({}) }));
vi.mock("../../../TasksGlobal/ProjectsFilterBody", () => ({ ProjectsFilterBody: () => null }));
vi.mock("../../../TasksGlobal/TasksGlobalFilterBody", () => ({ TasksGlobalFilterBody: () => null }));
vi.mock("../../../Scrumboard/CurrentSprint/ScrumTaskRow", () => ({
    default: ({ task, onChanged }: any) => <><span>{task.name}</span><button onClick={onChanged}>Odśwież</button></>,
}));
vi.mock("../../../Scrumboard/MyTasks/MyTasksFilterPanel", () => ({
    default: ({ toggles }: any) => <button onClick={() => toggles.setHoursFilledOnly(true)}>Godziny</button>,
}));

function data(id: number) {
    const contract = { id, ourId: "IK" + id };
    const milestone = { id: 10, _contract: contract, _type: { id: 5, name: "Etap" }, _dates: [] };
    const caseItem = { id: 20, status: "W trakcie", _type: { id: 7, isUniquePerMilestone: true } };
    const tasks = [{ id, name: "Zadanie " + id, status: "W trakcie" }];
    return [{ id, contract, milestonesWithCases: [{ milestone, casesWithTasks: [{ caseItem, tasks }] }] }];
}

beforeEach(() => {
    sessionStorage.clear();
    MainSetup.currentUser = { id: 1, userName: "Tester", systemRoleName: "ENVI_EMPLOYEE" } as typeof MainSetup.currentUser;
    vi.spyOn(MainSetup, "getCurrentUserAsPerson").mockReturnValue({ id: 1 } as any);
    return isolateRepositories(tasksGlobalRepository, scrumMyTasksRepository, contractsWithChildrenRepository);
});
afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

it.each(["Szukaj", "Odśwież", "ładowanie"])("TasksGlobal A → B odrzuca spóźnione %s projektu A", async action => {
    const storedObjects = [1, 2].map(id => ({ id, _ourId_Alias: "Projekt " + id }));
    sessionStorage.setItem("filtersableTableSnapshot_projects", JSON.stringify({ criteria: {}, storedObjects }));
    let finish!: () => void;
    let calls = 0;
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (url, options) => {
        if (!url.endsWith("contractsWithChildren")) return [];
        const id = JSON.parse(String(options.body)).orConditions[0]._project.id;
        if (id === 1 && ++calls === (action === "ładowanie" ? 1 : 2))
            return new Promise(resolve => { finish = () => resolve(data(3)); });
        return data(id);
    });
    render(<MemoryRouter><TasksGlobal /></MemoryRouter>);
    fireEvent.click(screen.getByText("Projekt 1"));
    if (action !== "ładowanie") {
        await screen.findByText("Zadanie 1");
        fireEvent.click(screen.getAllByText(action).pop()!);
    }
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(screen.getByText("Projekt 2"));
    await screen.findByText("Zadanie 2");
    const fresh = tasksGlobalRepository.items[0];
    await act(async () => finish());
    expect(tasksGlobalRepository.items.map(task => task.id)).toEqual([2]);
    expect(contractsWithChildrenRepository.items[0].id).toBe(2);
    fireEvent.click(screen.getByText("Zadanie 2"));
    expect(tasksGlobalRepository.currentItems[0]).toBe(fresh);
});

it("MyTasksTab usuwa wiersz i wybór po odfiltrowaniu wszystkich godzin", async () => {
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(data(1));
    render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Zadanie 1"));
    expect(scrumMyTasksRepository.currentItems[0].id).toBe(1);
    fireEvent.click(screen.getByText("Godziny"));
    expect(screen.queryByText("Zadanie 1")).toBeNull();
    expect(scrumMyTasksRepository.items).toEqual([]);
    expect(scrumMyTasksRepository.currentItems).toEqual([]);
    expect(JSON.parse(sessionStorage.getItem("filtersableTableSnapshot_scrumMyTasks_1_own")!).activeRowId).toBe(0);
});
