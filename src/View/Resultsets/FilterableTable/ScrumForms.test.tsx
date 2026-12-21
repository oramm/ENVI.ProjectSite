import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MainSetup from "../../../React/MainSetupReact";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import ContractTreePanel from "../../../Scrumboard/CurrentSprint/ContractTreePanel";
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
    fireEvent.click(await screen.findByText(name));
    fireEvent.click(icon("pencil")!);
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

it.each(["sprint", "moje"])("kolejka PUT godzin i niezależna kolejka statusu – %s", async mode => {
    const { writes, transport, server } = pendingWrites();
    const mine = mode === "moje";
    const repo = mine ? scrumMyTasksRepository : scrumTasksRepository;
    render(<MemoryRouter>{mine ? <MyTasksTab /> : <ContractTreePanel contract={contract as any} />}</MemoryRouter>);
    await screen.findByText("Pierwsze");
    const toggle = () => fireEvent.click(screen.getByText("Pełne"));
    const setStatus = async (status: string) => {
        fireEvent.click(document.querySelector(".scrum-task-row .scrum-status-toggle")!);
        fireEvent.click(await screen.findByText(status));
    };
    setEstimate(4);
    await setStatus("Do poprawy");
    if (mine) {
        toggle();
        await screen.findByText("Pierwsze");
    }
    setEstimate(6);
    await setStatus("Zrobione");
    expect(writes).toHaveLength(2);
    expect(server).toMatchObject({ estimatedHours: 4, status: "Do poprawy" });
    await act(async () => writes[1]());
    expect(server).toMatchObject({ estimatedHours: 4, status: "Zrobione" });
    await act(async () => writes[0]());
    expect(writes).toHaveLength(4);
    const latest = { estimatedHours: 6, status: "Zrobione" };
    expect(server).toMatchObject(latest);
    await act(async () => { writes[3](); writes[2](); });
    expect(repo.items[0]).toMatchObject(latest);
    if (mine) toggle();
    expect(repo.items[0]).toMatchObject(latest);
    expect(transport).toHaveBeenCalledTimes(mine ? 6 : 5);
    await edit("Pierwsze");
    expect(screen.getByLabelText("Szacowany czas [h]")).toHaveValue(6);
    expect(screen.getByDisplayValue("Zrobione")).toBeInTheDocument();
});

it("kolejka czeka na ponowienie PUT po 503 przed wysłaniem 6 h", async () => {
    const { writes, attempts, server } = pendingWrites(503);
    render(<MemoryRouter><ContractTreePanel contract={contract as any} /></MemoryRouter>);
    await screen.findByText("Pierwsze");
    vi.useFakeTimers();
    setEstimate(4);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    setEstimate(6);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(attempts).toEqual([{ estimatedHours: 4 }, { estimatedHours: 4 }]);
    expect(server.estimatedHours).toBe(4);
    expect(scrumTasksRepository.items[0].estimatedHours).toBe(1);
    await act(async () => writes[0]());
    await act(async () => writes[1]());
    expect(attempts[2]).toEqual({ estimatedHours: 6 });
    expect(server.estimatedHours).toBe(6);
    expect(scrumTasksRepository.items[0].estimatedHours).toBe(server.estimatedHours);
});

it("kolejka po błędzie kontynuuje zapisy i zachowuje ostatni sukces w obu drzewach", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { writes, attempts, server } = pendingWrites(200, 400, 200, 400);
    render(<MemoryRouter><ContractTreePanel contract={contract as any} /><MyTasksTab /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText("Pierwsze")).toHaveLength(2));
    setEstimate(4);
    setEstimate(5, 1);
    setEstimate(6);
    setEstimate(7, 1);
    expect(writes).toHaveLength(1);
    await act(async () => writes[0]());
    expect(attempts).toHaveLength(3);
    await act(async () => writes[1]());
    expect(attempts).toEqual([4, 5, 6, 7].map(estimatedHours => ({ estimatedHours })));
    expect(errors.mock.calls.filter(([message]) => message === "Błąd zapisu szac. czasu:")).toHaveLength(2);
    expect(server.estimatedHours).toBe(6);
    for (const repo of [scrumTasksRepository, scrumMyTasksRepository])
        expect(repo.items[0].estimatedHours).toBe(server.estimatedHours);
});

it("kolejka obu zamontowanych zakładek publikuje szacunek i PO–PT w obu drzewach", async () => {
    const { writes, server, transport } = pendingWrites();
    render(<MemoryRouter><ContractTreePanel contract={contract as any} /><MyTasksTab /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText("Pierwsze")).toHaveLength(2));
    function week(index: number, start: number) {
        const row = firstTask(index);
        fireEvent.click(row.querySelector(".scrum-rt .scrum-inline-value")!);
        const inputs = row.querySelectorAll(".scrum-week-hours.open input");
        inputs.forEach((input, i) => fireEvent.change(input, { target: { value: String(start + i) } }));
        fireEvent.keyDown(inputs[4], { key: "Enter" });
    }
    setEstimate(4);
    setEstimate(4, 1);
    week(0, 1);
    week(1, 2);
    expect(writes).toHaveLength(2);
    await act(async () => { writes[0](); writes[1](); });
    expect(writes).toHaveLength(4);
    await act(async () => { writes[3](); writes[2](); });
    const latest = { estimatedHours: 4, hoursMon: 2, hoursTue: 3, hoursWed: 4, hoursThu: 5, hoursFri: 6 };
    expect(server).toMatchObject(latest);
    for (const repo of [scrumTasksRepository, scrumMyTasksRepository]) expect(repo.items[0]).toMatchObject(latest);
    expect(screen.getAllByText("20 h")).toHaveLength(2);
    expect(transport).toHaveBeenCalledTimes(6);
});

function holdNextRead(transport: ReturnType<typeof pendingWrites>["transport"]) {
    const fetch = transport.getMockImplementation()!;
    let finish!: () => void;
    transport.mockImplementationOnce((url, options) => {
        const snapshot = fetch(url, options);
        return new Promise(resolve => { finish = () => resolve(snapshot); });
    });
    return () => finish();
}

it.each(["sprint", "moje", "pełne"])("kolejka po odmontowaniu wiersza zastępuje trwający odczyt – %s", async mode => {
    const { writes, transport, server } = pendingWrites();
    const sprintView = <MemoryRouter><ContractTreePanel contract={contract as any} /></MemoryRouter>;
    const source = render(sprintView);
    await screen.findByText("Pierwsze");
    setEstimate(4);
    setEstimate(6);
    source.unmount();

    if (mode === "pełne") {
        render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
        await screen.findByText("Pierwsze");
    }
    const before = transport.mock.calls.length;
    const finishRead = holdNextRead(transport);
    if (mode === "pełne") fireEvent.click(screen.getByText("Pełne"));
    else render(mode === "sprint" ? sprintView : <MemoryRouter><MyTasksTab /></MemoryRouter>);
    await waitFor(() => expect(transport).toHaveBeenCalledTimes(before + 1));
    expect(screen.queryByText("Pierwsze")).toBeNull();
    await act(async () => writes[0]());
    await act(async () => writes[1]());
    await act(async () => finishRead());
    expect(server.estimatedHours).toBe(6);
    const repo = mode === "sprint" ? scrumTasksRepository : scrumMyTasksRepository;
    expect(repo.items[0].estimatedHours).toBe(6);
    expect(screen.getAllByTitle("Kliknij, aby edytować szac. czas")[0]).toHaveTextContent("6 h");
});

function setupProjects() {
    const restore = isolateRepositories(projectsRepository, tasksGlobalRepository, contractsWithChildrenRepository);
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    sessionStorage.setItem("filtersableTableSnapshot_projects", JSON.stringify({
        criteria: {}, storedObjects: [{ id: 8, _ourId_Alias: "Projekt A" }, { id: 9, _ourId_Alias: "Projekt B" }],
    }));
    return restore;
}

it("kolejka TasksGlobal A → B → A kończy oba PUT przed zamontowaniem tabeli", async () => {
    const restore = setupProjects();
    const { writes, server, projectReads, transport } = pendingWrites();
    try {
        render(<MemoryRouter><TasksGlobal /></MemoryRouter>);
        fireEvent.click(screen.getByText("Projekt A"));
        await screen.findByText("Pierwsze");
        setEstimate(4);
        setEstimate(6);
        expect(writes).toHaveLength(1);
        fireEvent.click(screen.getByText("Projekt B"));
        await waitFor(() => expect(screen.queryByText(/Ładuję zadania/)).toBeNull());
        const finishRead = holdNextRead(transport);
        fireEvent.click(screen.getByText("Projekt A"));
        await waitFor(() => expect(projectReads).toEqual([1, 4]));
        await act(async () => writes[0]());
        await act(async () => writes[1]());
        expect(server.estimatedHours).toBe(6);
        expect(screen.getByText(/Ładuję zadania/)).toBeInTheDocument();
        await act(async () => finishRead());
        await screen.findByText("Pierwsze");
        expect(tasksGlobalRepository.items[0].estimatedHours).toBe(server.estimatedHours);
        expect(screen.getAllByTitle("Kliknij, aby edytować szac. czas")[0]).toHaveTextContent("6 h");
        expect(projectReads).toEqual([1, 4, 6]);
    } finally { restore(); }
});

it.each(["reset", "znane zadanie", "nowy wynik"])("kolejka ze sprintu w trakcie odczytu TasksGlobal – %s", async mode => {
    const restore = setupProjects();
    const { writes, server, projectReads, transport } = pendingWrites();
    try {
        render(<MemoryRouter><TasksGlobal /><ContractTreePanel contract={contract as any} /></MemoryRouter>);
        await screen.findByText("Pierwsze");
        // Szerszy filtr może zwrócić kontrakt spoza początkowej listy aktywnych.
        const newTask = mode === "nowy wynik";
        if (newTask) {
            sessionStorage.setItem("filtersableTableSnapshot_tasks_8", JSON.stringify({
                criteria: { statuses: [MainSetup.ContractStatuses.FINISHED] },
            }));
            transport.mockResolvedValueOnce(Response.json([]));
        }
        fireEvent.click(screen.getByText("Projekt A"));
        await waitFor(() => expect(screen.getAllByText("Wyczyść")).toHaveLength(2));
        setEstimate(4, newTask ? 0 : 1);
        setEstimate(6, newTask ? 0 : 1);
        const finishRead = holdNextRead(transport);
        if (mode !== "reset") {
            fireEvent.click(screen.getAllByText("Szukaj")[1]);
            await waitFor(() => expect(projectReads).toEqual(newTask ? [4] : [1, 4]));
        }
        await act(async () => writes[0]());
        if (mode === "reset") {
            fireEvent.click(screen.getAllByText("Wyczyść")[1]);
            expect.soft(tasksGlobalRepository.items[0].estimatedHours).toBe(4);
        }
        await act(async () => writes[1]());
        await act(async () => finishRead());
        expect(server.estimatedHours).toBe(6);
        expect(tasksGlobalRepository.items[0].estimatedHours).toBe(6);
        if (mode !== "reset") expect(projectReads).toEqual(newTask ? [4, 6] : [1, 4, 6]);
    } finally { restore(); }
});

it.each(["TasksGlobal", "sprint"])("kolejka TasksGlobal → %s wywołuje onSaved i odświeża projekt oraz filtr po ostatnim PUT", async target => {
    const restore = setupProjects();
    const { writes, server, projectReads, transport } = pendingWrites();
    sessionStorage.setItem("filtersableTableSnapshot_tasks_8", JSON.stringify({ criteria: { _owner: owner } }));
    try {
        render(<MemoryRouter><TasksGlobal /><ContractTreePanel contract={contract as any} /></MemoryRouter>);
        fireEvent.click(screen.getByText("Projekt A"));
        await waitFor(() => expect(screen.getAllByText("Pierwsze")).toHaveLength(2));
        setEstimate(4);
        setEstimate(6, target === "sprint" ? 1 : 0);
        expect(writes).toHaveLength(1);
        const finishRead = holdNextRead(transport);
        await act(async () => writes[0]());
        expect(tasksGlobalRepository.items[0].estimatedHours).toBe(4);
        expect(projectReads).toEqual([1, 4]);
        expect(server.estimatedHours).toBe(6);
        await act(async () => writes[1]());
        await act(async () => finishRead());
        expect(projectReads).toEqual([1, 4, 6, 6]);
        const reads = transport.mock.calls.slice(-2).map(([, options]) => JSON.parse(String(options.body)).orConditions[0]);
        expect(reads[0]._owner).toBeUndefined();
        expect(reads[1]._owner.id).toBe(owner.id);
        expect(tasksGlobalRepository.items[0].estimatedHours).toBe(server.estimatedHours);
        expect(scrumTasksRepository.items[0].estimatedHours).toBe(server.estimatedHours);
    } finally { restore(); }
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
    expect.soft(input).toHaveValue(4);
    if (mode === "w trakcie odczytu") {
        tasks[0].estimatedHours = 6;
        await refresh();
        expect(input).toHaveValue(4);
    }
    await act(async () => { fireEvent.blur(input); });
    const writes = transport.mock.calls.filter(([, options]) => options.method === "PUT");
    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toBe(MainSetup.serverUrl + "task/1");
    expect(JSON.parse(String(writes[0][1].body))).toMatchObject({ id: 1, estimatedHours: 4 });
    expect(screen.getAllByTitle(estimate)[0]).toHaveTextContent(tasks[0].estimatedHours + " h");
});
