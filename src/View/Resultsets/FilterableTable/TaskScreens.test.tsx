import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MainSetup from "../../../React/MainSetupReact";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import { confirmDelete } from "./tests/actions";
import { isolateRepositories } from "./tests/table";
import TasksGlobal from "../../../TasksGlobal/TasksGlobal";
import { contractsWithChildrenRepository, tasksGlobalRepository } from "../../../TasksGlobal/TasksGlobalController";
import ContractTreePanel from "../../../Scrumboard/CurrentSprint/ContractTreePanel";
import ScrumTaskRow from "../../../Scrumboard/CurrentSprint/ScrumTaskRow";
import ScrumboardApi from "../../../Scrumboard/ScrumboardApi";
import { scrumTasksRepository, scrumContractsWithChildrenRepository } from "../../../Scrumboard/ScrumboardController";
import MyTasksTab from "../../../Scrumboard/MyTasks/MyTasksTab";
import { scrumMyTasksRepository } from "../../../Scrumboard/ScrumboardController";

vi.mock("../../../Mailboxes/MailboxStatus", () => ({ MailboxesSection: () => null, useMailboxConfirmation: () => ({}) }));
vi.mock("../../../TasksGlobal/Modals/TasksGlobalModalButtons", () => ({
    TaskAddNewModalButton: () => null,
    TaskEditModalButton: ({ modalProps }: any) => <button onClick={async () => {
        const saved = await modalProps.repository.editItem({ ...modalProps.initialData, name: "Po zmianie" });
        modalProps.onEdit(saved);
    }}>Zapisz zadanie</button>,
}));
vi.mock("../../../TasksGlobal/ProjectsFilterBody", () => ({ ProjectsFilterBody: () => null }));
vi.mock("../../../TasksGlobal/TasksGlobalFilterBody", () => ({ TasksGlobalFilterBody: () => null }));
vi.mock("../../../Scrumboard/CurrentSprint/ScrumTaskRow", () => ({
    default: vi.fn(({ task, onChanged }: any) => <><span>{task.name}</span><button onClick={() => onChanged?.(task.id, { name: "Zadanie 2" })}>Odśwież</button></>),
}));
vi.mock("../../../Scrumboard/MyTasks/MyTasksFilterPanel", () => ({
    default: ({ toggles }: any) => <><button onClick={() => toggles.setHoursFilledOnly(true)}>Godziny</button>
        <button onClick={() => toggles.setFullTree(!toggles.fullTree)}>Pełne</button></>,
}));

function data(id: number) {
    const contract = { id, status: MainSetup.ContractStatuses.IN_PROGRESS, ourId: "IK" + id };
    const milestone = { id: 10, _contract: contract, _type: { id: 5, name: "Etap" }, _dates: [] };
    const caseItem = { id: 20, status: "W trakcie", _type: { id: 7, isUniquePerMilestone: true } };
    const tasks = [{ id, name: "Zadanie " + id, _owner: { id: 1 }, status: "W trakcie" }];
    return [{ id, contract, milestonesWithCases: [{ milestone, casesWithTasks: [{ caseItem, tasks }] }] }];
}

beforeEach(() => {
    sessionStorage.clear();
    MainSetup.currentUser = { id: 1, userName: "Tester", systemRoleName: "ENVI_EMPLOYEE" } as typeof MainSetup.currentUser;
    vi.spyOn(MainSetup, "getCurrentUserAsPerson").mockReturnValue({ id: 1 } as any);
    return isolateRepositories(scrumTasksRepository, scrumContractsWithChildrenRepository, tasksGlobalRepository, scrumMyTasksRepository, contractsWithChildrenRepository);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); });

it.each(["edycja", "usunięcie"])("błąd odczytu po zapisie – %s w obu widokach bez demontażu", async action => {
    vi.spyOn(ToolsFetch, "sendClientErrorReport").mockResolvedValue(undefined);
    const edit = action === "edycja";
    let reads = 0;
    const rows = data(1);
    const tasks = rows[0].milestonesWithCases[0].casesWithTasks[0].tasks;
    tasks.push({ ...tasks[0], id: 2, name: "Drugie" });
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (_, options) => {
        if (options.method === "PUT") return { ...tasks[0], name: "Po zmianie" };
        if (++reads === 3) throw new Error("offline");
        return structuredClone(rows);
    });
    const remove = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", remove);
    render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    await screen.findByText("Zadanie 1");
    const toggle = () => fireEvent.click(screen.getByText("Pełne"));
    toggle();
    fireEvent.click(await screen.findByText("Zadanie 1"));
    const header = document.querySelector("#milestone10_contract1 .accordion-button")!;
    if (edit) fireEvent.click(screen.getByText("Zapisz zadanie"));
    else await confirmDelete();
    await screen.findByText(/Zapis się udał.*odśwież/i);
    expect(header).toBeInTheDocument();
    expect(header).toHaveAttribute("aria-expanded", "true");
    for (let i = 0; i < 2; i++) {
        toggle();
        expect(screen.getByText("Drugie")).toBeInTheDocument();
        expect(screen.queryByText("Zadanie 1")).toBeNull();
        expect(scrumMyTasksRepository.items.map(t => t.name)).toEqual(edit ? ["Po zmianie", "Drugie"] : ["Drugie"]);
    }
    if (edit) tasks[0].name = "Po zmianie";
    else tasks.shift();
    tasks.push({ ...tasks[0], id: 3, name: "Po ponowieniu" });
    fireEvent.click(screen.getByRole("button", { name: "Ponów odczyt" }));
    await screen.findByText("Po ponowieniu");
    expect(screen.queryByText(/Zapis się udał/)).toBeNull();
    expect(transport.mock.calls.filter(([, options]) => options.method === "PUT")).toHaveLength(edit ? 1 : 0);
    expect(remove).toHaveBeenCalledTimes(edit ? 0 : 1);
});

it("błąd odczytu starej umowy nie zasłania nowej, pierwszy błąd można ponowić", async () => {
    vi.spyOn(ToolsFetch, "sendClientErrorReport").mockResolvedValue(undefined);
    let fail!: () => void;
    vi.spyOn(ToolsFetch, "fetchWithRetry")
        .mockImplementationOnce(() => new Promise((_, reject) => { fail = () => reject(new Error("stary")); }))
        .mockRejectedValueOnce(new Error("offline")).mockResolvedValue(data(2));
    const panel = (id: number) => <MemoryRouter><ContractTreePanel contract={data(id)[0].contract as any} /></MemoryRouter>;
    const view = render(panel(1));
    await waitFor(() => expect(fail).toBeDefined());
    view.rerender(panel(2));
    fireEvent.click(await screen.findByRole("button", { name: "Ponów odczyt" }));
    await screen.findByText("Zadanie 2");
    await act(async () => fail());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Zadanie 2")).toBeInTheDocument();
});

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

it.each(["sprint", "moje"])("pierwszy odczyt publikuje zadania bez ponownego renderowania drzewa – %s", async mode => {
    const rows = data(1);
    const repo = mode === "sprint" ? scrumTasksRepository : scrumMyTasksRepository;
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(rows);
    vi.mocked(ScrumTaskRow).mockClear();
    render(<MemoryRouter>{mode === "sprint" ? <ContractTreePanel contract={rows[0].contract as any} />
        : <MyTasksTab />}</MemoryRouter>);
    await screen.findByText("Zadanie 1");
    expect(transport).toHaveBeenCalledTimes(1);
    expect(repo.items).toEqual(rows[0].milestonesWithCases[0].casesWithTasks[0].tasks);
    expect(ScrumTaskRow).toHaveBeenCalledTimes(1);
});

it.each(["sprint", "moje"])("zmiana w wierszu odświeża źródło Scrumboardu – %s", async mode => {
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(data(1));
    render(<MemoryRouter>{mode === "sprint" ? <ContractTreePanel contract={data(1)[0].contract as any} />
        : <MyTasksTab />}</MemoryRouter>);
    await screen.findByText("Zadanie 1");
    const header = document.getElementById("milestone10_contract1");
    expect(header).toBeInTheDocument();
    fireEvent.click(screen.getByText("Odśwież"));
    await screen.findByText("Zadanie 2");
    expect(transport).toHaveBeenCalledTimes(1);
    expect(header).toBeInTheDocument();
    expect(screen.queryByText("Zadanie 1")).toBeNull();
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

it.each(["kontrakt", "osoba", "pełne"])("%s A → B → A zachowuje wybór i ignoruje spóźnione B", async mode => {
    const panel = mode === "kontrakt";
    const repo = panel ? scrumTasksRepository : scrumMyTasksRepository;
    vi.spyOn(MainSetup, "isRoleAllowed").mockReturnValue(true);
    vi.mocked(MainSetup.getCurrentUserAsPerson).mockReturnValue({ id: 1, name: "Anna" } as any);
    vi.spyOn(ScrumboardApi, "getPersons").mockResolvedValue([{ id: 2, name: "Jan" }] as any);
    const pending: (() => void)[] = [];
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (_, options) => {
        const condition = JSON.parse(String(options.body)).orConditions[0];
        const id = condition._owner?.id ?? condition.contractId;
        if (mode === "pełne" && condition._owner) return data(id + 10);
        return new Promise(resolve => pending.push(() => resolve(data(id))));
    });
    const view = (id: number) => <MemoryRouter>{panel
        ? <ContractTreePanel contract={{ id } as any} /> : <MyTasksTab />}</MemoryRouter>;
    const { rerender } = render(view(1));
    if (mode === "pełne") {
        await screen.findByText("Zadanie 11");
        fireEvent.click(screen.getByText("Pełne"));
    }
    const label = mode === "pełne" ? "Zadanie 11" : "Zadanie 1";
    const change = (id: number) => panel ? rerender(view(id)) : fireEvent.click(screen.getByText(id === 1 ? "Anna" : "Jan"));
    const ready = (n: number) => waitFor(() => expect(pending).toHaveLength(n));
    await ready(1);
    await act(async () => pending[0]());
    fireEvent.click(screen.getByText(label));
    const selected = repo.currentItems[0].id;
    change(2);
    await ready(2);
    await act(async () => pending[1]());
    change(1);
    await ready(3);
    expect(screen.queryByText(label)).toBeNull();
    await act(async () => pending[2]());
    expect(repo.currentItems[0]?.id).toBe(selected);
    change(2);
    await ready(4);
    change(1);
    await ready(5);
    await act(async () => pending[4]());
    await act(async () => pending[3]());
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(repo.currentItems[0]?.id).toBe(selected);
});

it("dopiero załadowany brak kontraktów osoby czyści wybór", async () => {
    const key = "filtersableTableSnapshot_scrumMyTasks_1_own";
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValueOnce(data(1)).mockResolvedValueOnce([]);
    const view = render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Zadanie 1"));
    view.unmount();
    render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    await screen.findByText("Brak zadań przypisanych do tej osoby.");
    expect(scrumMyTasksRepository.currentItems).toEqual([]);
    expect(JSON.parse(sessionStorage.getItem(key)!).activeRowId).toBe(0);
});

it.each(["sprint", "moje", "pełne"])("edycja i usunięcie przetrwają zmianę filtra – %s", async mode => {
    const sprint = mode === "sprint";
    const repo = sprint ? scrumTasksRepository : scrumMyTasksRepository;
    const owner = { id: 1, name: "Anna", surname: "Test" };
    const people = MainSetup.personsEnviRepository;
    const tasks = [1, 2].map(id => ({ id, name: "Zadanie " + id, estimatedHours: 2, _owner: owner, status: "W trakcie" }));
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (_, options) => {
        if (options.method === "PUT") {
            tasks[0].name = "Po zmianie";
            return { ...tasks[0] };
        }
        const rows = data(1);
        rows[0].milestonesWithCases[0].casesWithTasks[0].tasks = tasks.map(task => ({ ...task }));
        return rows;
    });
    vi.stubGlobal("fetch", vi.fn(async () => {
        tasks.shift();
        return Response.json({});
    }));
    try {
        MainSetup.personsEnviRepository = { items: [owner] } as typeof people;
        render(<MemoryRouter>{sprint ? <ContractTreePanel contract={data(1)[0].contract as any} /> : <MyTasksTab />}</MemoryRouter>);
        await screen.findByText("Zadanie 1");
        const toggle = () => fireEvent.click(screen.getByText("Pełne"));
        if (mode === "pełne") toggle();
        fireEvent.click(await screen.findByText("Zadanie 1"));
        fireEvent.click(screen.getByText("Zapisz zadanie"));
        await screen.findByText("Po zmianie");
        if (sprint) fireEvent.change(screen.getByRole("combobox"), { target: { value: "1" } });
        else {
            fireEvent.click(screen.getByText("Godziny"));
            toggle();
        }
        fireEvent.click(await screen.findByText("Po zmianie"));
        expect(repo.currentItems[0].name).toBe("Po zmianie");
        await confirmDelete();
        await waitFor(() => expect(screen.queryByText("Po zmianie")).toBeNull());
        await screen.findByText("Zadanie 2");
        if (sprint) fireEvent.change(screen.getByRole("combobox"), { target: { value: "" } });
        else toggle();
        await screen.findByText("Zadanie 2");
        expect(repo.items.map(item => item.id)).toEqual([2]);
        expect(screen.queryByText("Zadanie 1")).toBeNull();
        expect(screen.queryByText("Po zmianie")).toBeNull();
    } finally {
        MainSetup.personsEnviRepository = people;
    }
});
