import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MainSetup from "../../../React/MainSetupReact";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import ContractTreePanel from "../../../Scrumboard/CurrentSprint/ContractTreePanel";
import ScrumboardApi from "../../../Scrumboard/ScrumboardApi";
import MyTasksTab from "../../../Scrumboard/MyTasks/MyTasksTab";
import { scrumMyTasksRepository, scrumTasksRepository } from "../../../Scrumboard/ScrumboardController";
import TasksGlobal from "../../../TasksGlobal/TasksGlobal";
import { casesRepository, contractsWithChildrenRepository, projectsRepository, tasksGlobalRepository } from "../../../TasksGlobal/TasksGlobalController";
import { icon, submitModal } from "./tests/actions";
import { isolateRepositories } from "./tests/table";

vi.mock("../../../Mailboxes/MailboxStatus", () => ({ MailboxesSection: () => null, useMailboxConfirmation: () => ({}) }));
vi.mock("../../../TasksGlobal/ProjectsFilterBody", () => ({ ProjectsFilterBody: () => null }));
vi.mock("../../../TasksGlobal/TasksGlobalFilterBody", () => ({ TasksGlobalFilterBody: () => null }));
vi.mock("../../../Scrumboard/MyTasks/MyTasksFilterPanel", () => ({
    default: ({ toggles, onApply }: any) => <>
        <button onClick={() => toggles.setFullTree(!toggles.fullTree)}>Pełne</button>
        <button onClick={() => onApply({ _contract: contract })}>Filtruj umowę</button>
    </>,
}));

const owner = { id: 1, name: "Jan", surname: "Test", email: "jan@example.org" };
const contract = { id: 7, ourId: "IK7", status: MainSetup.ContractStatuses.IN_PROGRESS };

beforeEach(() => {
    const people = MainSetup.personsEnviRepository;
    MainSetup.personsEnviRepository = { items: [owner] } as typeof people;
    const restore = isolateRepositories(scrumTasksRepository, scrumMyTasksRepository, casesRepository);
    vi.spyOn(MainSetup, "isRoleAllowed").mockReturnValue(false);
    vi.spyOn(MainSetup, "getCurrentUserAsPerson").mockReturnValue(owner as any);
    vi.spyOn(ToolsFetch, "sendClientErrorReport").mockResolvedValue(undefined);
    return () => { MainSetup.personsEnviRepository = people; restore(); };
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); });

function treeData() {
    const milestone = { id: 10, _contract: contract, _type: { id: 5, name: "Etap" }, _dates: [] };
    const caseItem = { id: 20, _parent: milestone, _type: { id: 7, isUniquePerMilestone: true },
        status: "W trakcie", description: "", _typeFolderNumber_TypeName_Number_Name: "Rodzic" };
    const tasks = ["Pierwsze", "Drugie"].map((name, i) => ({
        id: i + 1, name, _parent: caseItem, _owner: owner, status: "W trakcie", description: "", estimatedHours: 1,
    }));
    const rows = [{ id: 7, contract, milestonesWithCases: [{ milestone, casesWithTasks: [{ caseItem, tasks }] }] }];
    return { rows, tasks, caseItem };
}

function sprint(mine = false) {
    const { rows, tasks, caseItem } = treeData();
    let finish!: () => void;
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValueOnce(structuredClone(rows))
        .mockImplementation(async (_, options) => {
            if (options.method === "PUT") {
                const body = JSON.parse(String(options.body));
                tasks[0].estimatedHours = body.estimatedHours;
                return structuredClone(tasks[0]);
            }
            return new Promise(resolve => { finish = () => resolve(structuredClone(rows)); });
        });
    render(<MemoryRouter>{mine ? <MyTasksTab /> : <ContractTreePanel contract={contract as any} />}</MemoryRouter>);
    return { rows, tasks, caseItem, transport, refresh: async () => {
        await waitFor(() => expect(finish).toBeDefined());
        await act(async () => finish());
    } };
}

async function edit(name: string) {
    const target = await screen.findByText(name);
    fireEvent.click(target);
    fireEvent.click(icon("pencil", target.closest(".row") ?? document)!);
    return screen.findByPlaceholderText("Dodaj komentarz");
}

async function saveHours() {
    await edit("Pierwsze");
    fireEvent.change(screen.getByLabelText("Szacowany czas [h]"), { target: { value: "4" } });
    await submitModal();
}

function pendingWrites(...statuses: number[]) {
    const { rows, tasks } = treeData();
    const server = tasks[0];
    const attempts: unknown[] = [];
    const projectReads: number[] = [];
    const writes: (() => void)[] = [];
    const transport = vi.fn(async (url: string, options: RequestInit) => {
        const body = JSON.parse(String(options.body));
        if (options.method !== "PUT") {
            if (!url.endsWith("contractsWithChildren")) return Response.json([]);
            if (body.orConditions[0]._project?.id === 9) return Response.json([]);
            if (body.orConditions[0]._project) projectReads.push(server.estimatedHours);
            return Response.json(rows);
        }
        const change = url.endsWith("/status") ? { status: body.status } : body;
        attempts.push(change);
        const status = statuses.shift() ?? 200;
        if (status !== 200) return Response.json({}, { status });
        // Serwer zapisuje teraz. Dostarczenie migawki z chwili zapisu kontroluje test.
        Object.assign(server, change);
        const response = Response.json(server);
        return new Promise<Response>(resolve => writes.push(() => resolve(response)));
    });
    vi.stubGlobal("fetch", transport);
    return { writes, transport, attempts, server, projectReads };
}

function firstTask(view: number) {
    return screen.getAllByText("Pierwsze")[view].closest(".scrum-task-row")!;
}

function setEstimate(value: number, view = 0) {
    const row = firstTask(view);
    fireEvent.click(row.querySelector('[title="Kliknij, aby edytować szac. czas"]')!);
    const input = row.querySelector(".scrum-inline-input")!;
    fireEvent.change(input, { target: { value: String(value) } });
    fireEvent.blur(input);
}

it.each(["sprint", "moje"])("lokalne potwierdzenie bez odczytu po zapisie godzin i statusu – %s", async mode => {
    const { writes, transport, server } = pendingWrites();
    const mine = mode === "moje";
    const repo = mine ? scrumMyTasksRepository : scrumTasksRepository;
    render(<MemoryRouter>{mine ? <MyTasksTab /> : <ContractTreePanel contract={contract as any} />}</MemoryRouter>);
    await screen.findByText("Pierwsze");
    const setStatus = async (status: string) => {
        fireEvent.click(document.querySelector(".scrum-task-row .scrum-status-toggle")!);
        fireEvent.click(await screen.findByText(status));
    };
    setEstimate(4);
    await setStatus("Do poprawy");
    setEstimate(6);
    await setStatus("Zrobione");
    expect(writes).toHaveLength(4);
    await act(async () => { writes[1](); writes[0](); });
    const latest = { estimatedHours: 6, status: "Zrobione" };
    expect(server).toMatchObject(latest);
    await act(async () => { writes[3](); writes[2](); });
    expect(repo.items[0]).toMatchObject(latest);
    expect(transport.mock.calls.filter(([, options]) => options.method === "POST").length).toBe(1);
    await edit("Pierwsze");
    expect(screen.getByLabelText("Szacowany czas [h]")).toHaveValue(6);
    expect(screen.getByDisplayValue("Zrobione")).toBeInTheDocument();
});

function setupProjects() {
    const restore = isolateRepositories(projectsRepository, tasksGlobalRepository, contractsWithChildrenRepository);
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    sessionStorage.setItem("filtersableTableSnapshot_projects", JSON.stringify({
        criteria: {}, storedObjects: [{ id: 8, _ourId_Alias: "Projekt A" }, { id: 9, _ourId_Alias: "Projekt B" }],
    }));
    return restore;
}

it("TasksGlobal A → B → A odczytuje zapis mimo błędu wyszukiwania", async () => {
    const restore = setupProjects();
    const { rows, tasks } = treeData();
    let confirm!: () => void;
    let fail!: () => void;
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (url, options) => {
        if (options.method === "PUT") return new Promise(resolve => {
            confirm = () => { tasks[0].estimatedHours = 4; resolve({ estimatedHours: 4 }); };
        });
        if (!url.endsWith("contractsWithChildren")) return [];
        return JSON.parse(String(options.body)).orConditions[0]._project.id === 9 ? [] : structuredClone(rows);
    });
    try {
        render(<MemoryRouter><TasksGlobal /></MemoryRouter>);
        fireEvent.click(screen.getByText("Projekt A"));
        await screen.findByText("Pierwsze");
        setEstimate(4);
        fireEvent.click(screen.getByText("Projekt B"));
        await waitFor(() => expect(screen.queryByText(/Ładuję zadania/)).toBeNull());
        fireEvent.click(screen.getByText("Projekt A"));
        await screen.findByText("Pierwsze");
        expect(tasksGlobalRepository.items[0].estimatedHours).toBe(1);
        transport.mockImplementationOnce(() => new Promise((_, reject) => {
            fail = () => reject(new Error("offline"));
        }));
        fireEvent.click(screen.getAllByText("Szukaj")[1]);
        await waitFor(() => expect(fail).toBeDefined());
        await act(async () => confirm());
        await act(async () => fail());
        expect(firstTask(0)).toHaveTextContent("4 h");
        expect(tasksGlobalRepository.items[0].estimatedHours).toBe(4);
    } finally { restore(); }
});

it("spóźniona odpowiedź wiersza nie cofa zapisu formularza w drugim drzewie", async () => {
    const { rows, tasks } = treeData();
    let finish!: () => void;
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (url, options) => {
        if (options.method !== "PUT") return structuredClone(rows);
        tasks[0].estimatedHours = JSON.parse(String(options.body)).estimatedHours;
        const saved = structuredClone(tasks[0]);
        if (url.endsWith("/hours")) return new Promise(resolve => { finish = () => resolve(saved); });
        return saved;
    });
    render(<MemoryRouter><ContractTreePanel contract={contract as any} /><MyTasksTab /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText("Pierwsze")).toHaveLength(2));
    setEstimate(4);
    expect(tasks[0].estimatedHours).toBe(4);
    fireEvent.click(screen.getAllByText("Pierwsze")[1]);
    fireEvent.click(icon("pencil")!);
    fireEvent.change(await screen.findByLabelText("Szacowany czas [h]"), { target: { value: "6" } });
    await submitModal();
    await screen.findByText("6 h");
    await act(async () => finish());
    // Drzewa są niezależne. Odpowiedź Sprintu nie może zmienić formularza w Moich zadaniach.
    expect(firstTask(1)).toHaveTextContent("6 h");
    expect(scrumMyTasksRepository.items[0].estimatedHours).toBe(6);
    expect(tasks[0].estimatedHours).toBe(6);
});

it("Resetuj czasy po dwóch PUT nie uruchamia kolejnego zapisu po odpowiedzi", async () => {
    const { rows, tasks } = treeData();
    const writes: (() => void)[] = [];
    const task = tasks[0] as typeof tasks[0] & { hoursMon?: number };
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (url, options) => {
        if (url.endsWith("/hours/reset")) {
            task.hoursMon = 0;
            return { ok: true };
        }
        if (options.method !== "PUT") return structuredClone(rows);
        task.hoursMon = JSON.parse(String(options.body)).hoursMon;
        const saved = structuredClone(task);
        return new Promise(resolve => writes.push(() => resolve(saved)));
    });
    render(<MemoryRouter><ContractTreePanel contract={contract as any} /><MyTasksTab /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText("Pierwsze")).toHaveLength(2));
    for (const [index, hours] of [4, 6].entries()) {
        const row = firstTask(index);
        fireEvent.click(row.querySelector(".scrum-rt .scrum-inline-value")!);
        const input = row.querySelector(".scrum-week-hours.open input")!;
        fireEvent.change(input, { target: { value: String(hours) } });
        fireEvent.keyDown(input, { key: "Enter" });
    }
    expect(task.hoursMon).toBe(6);
    await ScrumboardApi.resetHours();
    await act(async () => { writes[1](); writes[0](); });
    expect(writes).toHaveLength(2);
    expect(task.hoursMon).toBe(0);
});

it("filtr kontraktu zastosowany przed odpowiedzią PUT zachowuje potwierdzone godziny", async () => {
    const { writes, transport } = pendingWrites();
    render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    await screen.findByText("Pierwsze");
    setEstimate(4);
    // Odczyt filtra zwraca jeszcze stan sprzed PUT.
    transport.mockResolvedValueOnce(Response.json(treeData().rows));
    fireEvent.click(screen.getByText("Filtruj umowę"));
    await screen.findByText("Pierwsze");
    expect(transport.mock.calls.map(([, options]) => options.method)).toEqual(["POST", "PUT", "POST"]);
    expect(JSON.parse(String(transport.mock.calls[2][1].body)).orConditions[0]._contract.id).toBe(contract.id);
    expect(scrumMyTasksRepository.items[0].estimatedHours).toBe(1);
    await act(async () => writes[0]());
    expect(scrumMyTasksRepository.items[0].estimatedHours).toBe(4);
    expect(screen.getAllByTitle("Kliknij, aby edytować szac. czas")[0]).toHaveTextContent("4 h");
});

it.each(["Drugie", "Sprawa: Rodzic"])("opóźniony odczyt zachowuje szkic otwartego formularza – %s", async name => {
    const { tasks, caseItem, transport, refresh } = sprint();
    await saveHours();
    const field = await edit(name);
    fireEvent.change(field, { target: { value: "Moje uwagi" } });
    const updated = name === "Drugie" ? tasks[1] : caseItem;
    updated.description = "Nowe uwagi z serwera";
    await refresh();
    expect(screen.getByPlaceholderText("Dodaj komentarz")).toHaveValue("Moje uwagi");
    fireEvent.click(screen.getByText("Zatwierdź"));
    await screen.findByText(/Dane zmieniły się/);
    expect(transport.mock.calls.filter(([, options]) => options.method === "PUT")).toHaveLength(1);
    fireEvent.click(screen.getByText("Anuluj"));
    await waitFor(() => expect(field).not.toBeInTheDocument());
    fireEvent.click(icon("pencil")!);
    expect(await screen.findByDisplayValue("Nowe uwagi z serwera")).toBeInTheDocument();
});

it.each(["zadanie", "sprawa", "zadanie po anulowaniu poprzedniego okna"])("zniknięcie rekordu zachowuje szkic i blokuje zapis – %s", async mode => {
    const task = mode !== "sprawa";
    const name = task ? "Drugie" : "Sprawa: Rodzic";
    const { rows, tasks, transport, refresh } = sprint(task);
    let finishWrite: (() => void) | undefined;
    if (mode === "zadanie po anulowaniu poprzedniego okna") {
        const first = await edit("Pierwsze");
        fireEvent.change(first, { target: { value: "Zapis w toku" } });
        transport.mockImplementationOnce(() => new Promise(resolve => {
            finishWrite = () => resolve({ ...tasks[0], description: "Zapis w toku" });
        }));
        const submit = screen.getByText("Zatwierdź");
        await waitFor(() => expect(submit).toBeEnabled());
        fireEvent.click(submit);
        await waitFor(() => expect(finishWrite).toBeDefined());
        fireEvent.click(screen.getByText("Anuluj"));
        await waitFor(() => expect(first).not.toBeInTheDocument());
    } else await saveHours();
    const field = await edit(name);
    fireEvent.change(field, { target: { value: "Szkic do skopiowania" } });
    await act(async () => finishWrite?.());
    if (task) tasks.pop();
    else rows[0].milestonesWithCases[0].casesWithTasks = [];
    await refresh();
    expect(screen.queryByText(name)).toBeNull();
    expect(field).toBeInTheDocument();
    expect(field).toHaveValue("Szkic do skopiowania");
    fireEvent.click(screen.getByText("Zatwierdź"));
    await screen.findByText(/Skopiuj swoje zmiany/);
    expect(field).toHaveValue("Szkic do skopiowania");
    expect(transport.mock.calls.filter(([, options]) => options.method === "PUT")).toHaveLength(1);
    fireEvent.click(screen.getByText("Anuluj"));
    await waitFor(() => expect(field).not.toBeInTheDocument());
});

it.each(["po odczycie", "w trakcie odczytu"])("modal 1 → 4 h, inline i blur bez drugiego PUT – %s", async mode => {
    const { tasks, transport, refresh } = sprint();
    await saveHours();
    if (mode === "po odczycie") await refresh();
    const estimate = "Kliknij, aby edytować szac. czas";
    fireEvent.click(screen.getAllByTitle(estimate)[0]);
    const input = document.querySelector<HTMLInputElement>(".scrum-inline-input")!;
    expect(input).toHaveValue(mode === "po odczycie" ? 4 : 1);
    if (mode === "w trakcie odczytu") {
        tasks[0].estimatedHours = 6;
        await refresh();
        expect(input).toHaveValue(1);
    }
    await act(async () => { fireEvent.blur(input); });
    const writes = transport.mock.calls.filter(([, options]) => options.method === "PUT");
    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toBe(MainSetup.serverUrl + "task/1");
    expect(JSON.parse(String(writes[0][1].body))).toMatchObject({ id: 1, estimatedHours: 4 });
    expect(screen.getAllByTitle(estimate)[0]).toHaveTextContent(tasks[0].estimatedHours + " h");
});

function day(index: number, value: string) {
    const row = firstTask(0);
    fireEvent.click(row.querySelector(".scrum-rt .scrum-inline-value")!);
    const input = row.querySelectorAll(".scrum-week-hours.open input")[index];
    fireEvent.change(input, { target: { value } });
    return input;
}

it.each(["sprint", "moje"])("kolejny zapis tygodnia zachowuje poniedziałek – %s", async mode => {
    const { writes, attempts, transport } = pendingWrites();
    render(<MemoryRouter>{mode === "moje" ? <MyTasksTab /> : <ContractTreePanel contract={contract as any} />}</MemoryRouter>);
    await screen.findByText("Pierwsze");
    fireEvent.keyDown(day(0, "4"), { key: "Enter" });
    await act(async () => writes[0]());
    const tue = day(1, "2");
    expect(firstTask(0).querySelector('[placeholder="PO"]')).toHaveValue(4);
    fireEvent.keyDown(tue, { key: "Enter" });
    expect(attempts[1]).toMatchObject({ hoursMon: 4, hoursTue: 2 });
    await act(async () => writes[1]());
    expect(transport.mock.calls.map(([, options]) => options.method)).toEqual(["POST", "PUT", "PUT"]);
    expect(firstTask(0).querySelector(".scrum-rt")).toHaveTextContent("6 h");
});

async function commentOnly() {
    fireEvent.change(await edit("Pierwsze"), { target: { value: "Tylko komentarz" } });
    expect(screen.getByLabelText("Szacowany czas [h]")).toHaveValue(4);
    await submitModal();
}

it("Sprint: sam komentarz po edycji wiersza zachowuje 4 h", async () => {
    const { transport } = sprint();
    await screen.findByText("Pierwsze");
    setEstimate(4);
    await screen.findByText("4 h");
    await commentOnly();
    expect(transport.mock.calls[2][0]).toBe(MainSetup.serverUrl + "task/1");
    expect(JSON.parse(String(transport.mock.calls[2][1].body))).toMatchObject({
        description: "Tylko komentarz", estimatedHours: 4,
    });
});

it.each(["sukces", "błąd", "filtr", "formularz"])("Wyczyść przed odpowiedzią drzewa zachowuje 4 h w formularzu – %s", async result => {
    const restore = setupProjects();
    const { rows, tasks } = treeData();
    const writes: RequestInit[] = [];
    let finish: (() => void) | undefined;
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (url, options) => {
        if (options.method === "PUT") {
            writes.push(options);
            Object.assign(tasks[0], JSON.parse(String(options.body)));
            return structuredClone(tasks[0]);
        }
        if (!url.endsWith("contractsWithChildren")) return [];
        if (writes.length !== 1 || finish) return structuredClone(rows);
        return new Promise((resolve, reject) => {
            finish = () => result === "błąd" ? reject(new Error("offline")) : resolve(structuredClone(rows));
        });
    });
    try {
        render(<MemoryRouter><TasksGlobal /></MemoryRouter>);
        fireEvent.click(screen.getByText("Projekt A"));
        await screen.findByText("Pierwsze");
        if (result === "filtr") {
            const original = tasksGlobalRepository.items[0];
            fireEvent.click(screen.getAllByText("Szukaj")[1]);
            await waitFor(() => expect(tasksGlobalRepository.items[0]).not.toBe(original));
        }
        if (result === "formularz") await saveHours();
        else setEstimate(4);
        await waitFor(() => expect(finish).toBeDefined());
        fireEvent.click(screen.getAllByText("Wyczyść")[1]);
        await act(async () => finish!());
        expect(firstTask(0)).toHaveTextContent("4 h");
        expect(tasksGlobalRepository.items[0].estimatedHours).toBe(4);
        await commentOnly();
        expect(JSON.parse(String(writes[1].body))).toMatchObject({ estimatedHours: 4, description: "Tylko komentarz" });
    } finally { restore(); }
});
