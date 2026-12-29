import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GeneralModal } from "../../Modals/GeneralModal";
import { useFormContext } from "../../Modals/FormContext";
import { TaskGlobalModalBody } from "../../../TasksGlobal/Modals/TaskGlobalModalBody";
import ScrumboardMainView from "../../../Scrumboard/ScrumboardMainView";
import { dirtyTaskEdit, TaskAddNewModalButton } from "../../../TasksGlobal/Modals/TasksGlobalModalButtons";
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
        <button onClick={() => toggles.setOnlyMine(!toggles.onlyMine)}>Tylko moje</button>
        <button onClick={() => onApply({ _contract: contract })}>Filtruj umowę</button>
    </>,
}));

const owner = { id: 1, name: "Jan", surname: "Test", email: "jan@example.org" };
const contract = { id: 7, ourId: "IK7", status: MainSetup.ContractStatuses.IN_PROGRESS };

beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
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
                Object.assign(tasks[0], body);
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
    fireEvent.click(icon("pencil", target.closest(".ui-row") ?? document)!);
    return screen.findByPlaceholderText("Dodaj komentarz");
}

async function saveHours(value = "4") {
    await edit("Pierwsze");
    fireEvent.change(screen.getByLabelText("Szacowany czas [h]"), { target: { value } });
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

it("filtr kontraktu nie przyjmuje spóźnionego PUT z innego drzewa", async () => {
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
    expect(scrumMyTasksRepository.items[0].estimatedHours).toBe(1);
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
    expect(attempts[1]).toEqual({ hoursTue: 2 });
    await act(async () => writes[1]());
    expect(transport.mock.calls.map(([, options]) => options.method)).toEqual(["POST", "PUT", "PUT"]);
    expect(firstTask(0).querySelector(".scrum-rt")).toHaveTextContent("6 h");
});

function expectComment(options: RequestInit) {
    const body = JSON.parse(String(options.body));
    expect(body).toMatchObject({ id: 1, description: "Tylko komentarz", _fieldsToUpdate: ["description"] });
    expect(Object.keys(body).filter(key => /^(estimatedHours|hours|_originalData)/.test(key))).toEqual([]);
}

async function commentOnly(hours = 4) {
    fireEvent.change(await edit("Pierwsze"), { target: { value: "Tylko komentarz" } });
    expect(screen.getByLabelText("Szacowany czas [h]")).toHaveValue(hours);
    await submitModal();
}

it("Sprint: sam komentarz po edycji wiersza zachowuje 4 h", async () => {
    const { transport } = sprint();
    await screen.findByText("Pierwsze");
    setEstimate(4);
    await screen.findByText("4 h");
    await commentOnly();
    expect(transport.mock.calls[2][0]).toBe(MainSetup.serverUrl + "task/1");
    expectComment(transport.mock.calls[2][1]);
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
        expectComment(writes[1]);
    } finally { restore(); }
});

it.each(["sprint", "moje"])("P1-N4: filtr lokalny podczas odświeżenia po zapisie – %s", async mode => {
    const { refresh, transport } = sprint(mode === "moje");
    await saveHours("6");
    if (mode === "moje") fireEvent.click(screen.getByText("Tylko moje"));
    else fireEvent.change(screen.getByRole("combobox"), { target: { value: "1" } });
    await refresh();
    expect(firstTask(0)).toHaveTextContent("6 h");
    await commentOnly(6);
    expectComment(transport.mock.calls.filter(([, o]) => o.method === "PUT")[1][1]);
});

it("P2-N1: bez osoby nie ma żądania ani ładowania", async () => {
    vi.mocked(MainSetup.getCurrentUserAsPerson).mockReturnValue(undefined);
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry");
    render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    await screen.findByText("Brak zadań przypisanych do tej osoby.");
    expect(transport).not.toHaveBeenCalled();
});

it.each(["umowa", "osoba"])("P1-N3: szybki powrót do A czeka na wynik – %s", async mode => {
    const other = { ...owner, id: 2, name: "Adam" };
    vi.mocked(MainSetup.isRoleAllowed).mockReturnValue(true);
    vi.spyOn(ScrumboardApi, "getPersons").mockResolvedValue([other] as any);
    const { rows } = treeData();
    const pending: (() => void)[] = [];
    const writes: RequestInit[] = [];
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValueOnce(structuredClone(rows))
        .mockImplementation(async (_, options) => {
            if (options.method === "PUT") {
                writes.push(options);
                return { id: 1, estimatedHours: 4 };
            }
            return new Promise(resolve => pending.push(() => resolve(structuredClone(rows))));
        });
    const panel = (item: typeof contract) => <MemoryRouter>{mode === "umowa"
        ? <ContractTreePanel contract={item as any} /> : <MyTasksTab />}</MemoryRouter>;
    const { rerender } = render(panel(contract));
    await screen.findByText("Pierwsze");
    if (mode === "umowa") {
        rerender(panel({ ...contract, id: 8 }));
        await waitFor(() => expect(pending).toHaveLength(1));
        rerender(panel(contract));
    } else {
        fireEvent.click(screen.getByText("Adam Test"));
        await waitFor(() => expect(pending).toHaveLength(1));
        fireEvent.click(screen.getByRole("button", { name: "Jan Test" }));
    }
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(screen.queryByText("Pierwsze")).toBeNull();
    await act(async () => pending[0]());
    expect(screen.queryByText("Pierwsze")).toBeNull();
    await act(async () => pending[1]());
    setEstimate(4);
    await screen.findByText("4 h");
    await commentOnly();
    expectComment(writes[1]);
});

it.each(["wiersz", "formularz"])("P1-N1 i N2: pełne drzewo zachowuje 6 h po starej odpowiedzi – %s", async mode => {
    const { rows, tasks } = treeData();
    const writes: RequestInit[] = [];
    let release!: () => void;
    let ownerReads = 0;
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (_, options) => {
        const body = JSON.parse(String(options.body));
        if (options.method !== "PUT") {
            if (body.orConditions[0]._owner && ++ownerReads > 1) throw new Error("offline");
            return structuredClone(rows);
        }
        writes.push(options);
        Object.assign(tasks[0], body);
        const snapshot = structuredClone(tasks[0]);
        if (writes.length === 1) return new Promise(resolve => { release = () => resolve(snapshot); });
        return snapshot;
    });
    render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    await screen.findByText("Pierwsze");
    setEstimate(4);
    fireEvent.click(screen.getByText("Pełne"));
    await screen.findByText("4 h");
    if (mode === "wiersz") setEstimate(6);
    else {
        await edit("Pierwsze");
        fireEvent.change(screen.getByLabelText("Szacowany czas [h]"), { target: { value: "6" } });
        await submitModal();
    }
    await screen.findByText("6 h");
    await act(async () => release());
    expect(scrumMyTasksRepository.items[0].estimatedHours).toBe(6);
    expect(firstTask(0)).toHaveTextContent("6 h");
    await commentOnly(6);
    expectComment(writes[2]);
    expect(ownerReads).toBe(1);
    expect(tasks[0].estimatedHours).toBe(6);
});

it.each([false, true])("P1-4 i N1: wtorek po resecie z okna, opóźniony PUT %s", async delayed => {
    vi.mocked(MainSetup.isRoleAllowed).mockReturnValue(true);
    vi.spyOn(ScrumboardApi, "getPersons").mockResolvedValue([]);
    const { rows, tasks } = treeData();
    const task = Object.assign(tasks[0], { hoursMon: null as number | null });
    const writes: unknown[] = [];
    let release!: () => void;
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (url, options) => {
        if (url.endsWith("/hours/reset")) {
            task.hoursMon = null;
            return { ok: true };
        }
        if (options.method !== "PUT") return structuredClone(rows);
        const body = JSON.parse(String(options.body));
        writes.push(body);
        Object.assign(task, body);
        const snapshot = structuredClone(task);
        if (delayed && writes.length === 1) return new Promise(resolve => { release = () => resolve(snapshot); });
        return snapshot;
    });
    render(<MemoryRouter initialEntries={["/?tab=myTasks"]}><ScrumboardMainView /></MemoryRouter>);
    await screen.findByText("Pierwsze");
    fireEvent.keyDown(day(0, "4"), { key: "Enter" });
    if (!delayed) await screen.findByText("4 h");
    expect(task.hoursMon).toBe(4);
    fireEvent.click(screen.getByText("Resetuj czasy"));
    fireEvent.click(await screen.findByText("Potwierdź"));
    await waitFor(() => expect(task.hoursMon).toBeNull());
    if (delayed) {
        fireEvent.click(screen.getByText("Pełne"));
        await screen.findByText("Pierwsze");
        await act(async () => release());
        expect(scrumMyTasksRepository.items[0].hoursMon).toBeNull();
    }
    fireEvent.keyDown(day(1, "2"), { key: "Enter" });
    await screen.findByText("2 h");
    expect(writes).toEqual([{ hoursMon: 4 }, { hoursTue: 2 }]);
    expect(task.hoursMon).toBeNull();
});

it("P1-5: sam komentarz z nieaktualnego drzewa po zmianie w Sprincie", async () => {
    const { rows, tasks } = treeData();
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (_, options) => {
        if (options.method !== "PUT") return structuredClone(rows);
        Object.assign(tasks[0], JSON.parse(String(options.body)));
        return structuredClone(tasks[0]);
    });
    render(<MemoryRouter><ContractTreePanel contract={contract as any} /><MyTasksTab /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText("Pierwsze")).toHaveLength(2));
    setEstimate(4);
    await screen.findByText("4 h");
    fireEvent.click(screen.getAllByText("Pierwsze")[1]);
    fireEvent.click(icon("pencil")!);
    fireEvent.change(await screen.findByPlaceholderText("Dodaj komentarz"), { target: { value: "Tylko komentarz" } });
    expect(screen.getByLabelText("Szacowany czas [h]")).toHaveValue(1);
    await submitModal();
    expectComment(transport.mock.calls.filter(([, o]) => o.method === "PUT")[1][1]);
    expect(tasks[0].estimatedHours).toBe(4);
});

it.each(["ładowanie", "wyczyść"])("P1-S1: komentarz po powrocie do projektu – %s", async mode => {
    const restore = setupProjects();
    const { rows, tasks } = treeData();
    const writes: RequestInit[] = [];
    let release!: () => void;
    let confirm!: () => void;
    let reads = 0;
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (url, options) => {
        if (options.method === "PUT") {
            writes.push(options);
            if (writes.length === 1) return new Promise(resolve => {
                confirm = () => { tasks[0].estimatedHours = 4; resolve({ estimatedHours: 4 }); };
            });
            Object.assign(tasks[0], JSON.parse(String(options.body)));
            return structuredClone(tasks[0]);
        }
        if (!url.endsWith("contractsWithChildren")) return [];
        if (JSON.parse(String(options.body)).orConditions[0]._project.id === 9) return [];
        const snapshot = structuredClone(rows);
        if (++reads === (mode === "ładowanie" ? 2 : 3))
            return new Promise(resolve => { release = () => resolve(snapshot); });
        return snapshot;
    });
    try {
        render(<MemoryRouter><TasksGlobal /></MemoryRouter>);
        fireEvent.click(screen.getByText("Projekt A"));
        await screen.findByText("Pierwsze");
        setEstimate(4);
        fireEvent.click(screen.getByText("Projekt B"));
        await waitFor(() => expect(screen.queryByText(/Ładuję zadania/)).toBeNull());
        fireEvent.click(screen.getByText("Projekt A"));
        if (mode === "wyczyść") await screen.findByText("Pierwsze");
        else await waitFor(() => expect(release).toBeDefined());
        await act(async () => confirm());
        await waitFor(() => expect(release).toBeDefined());
        if (mode === "wyczyść") fireEvent.click(screen.getAllByText("Wyczyść")[1]);
        await act(async () => release());
        await commentOnly(1);
        expectComment(writes[1]);
        expect(tasks[0].estimatedHours).toBe(4);
    } finally { restore(); }
});

it("bez zmian oraz po cofnięciu zmiany formularz i tydzień nie wysyłają PUT", async () => {
    const { transport } = sprint();
    await edit("Pierwsze");
    const input = screen.getByLabelText("Szacowany czas [h]");
    fireEvent.change(input, { target: { value: "2" } });
    fireEvent.change(input, { target: { value: "1" } });
    await submitModal();
    const mon = day(0, "4");
    fireEvent.change(mon, { target: { value: "" } });
    fireEvent.keyDown(mon, { key: "Enter" });
    expect(firstTask(0).querySelector(".scrum-week-hours.open")).toBeNull();
    expect(transport.mock.calls.filter(([, o]) => o.method === "PUT")).toHaveLength(0);
});

it("tydzień przesyła wyczyszczony dzień i drugą zmianę razem", async () => {
    const { writes, attempts } = pendingWrites();
    render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    await screen.findByText("Pierwsze");
    fireEvent.keyDown(day(0, "4"), { key: "Enter" });
    await act(async () => writes[0]());
    const mon = day(0, "");
    fireEvent.change(firstTask(0).querySelector('[placeholder="WT"]')!, { target: { value: "2" } });
    fireEvent.keyDown(mon, { key: "Enter" });
    expect(attempts[1]).toEqual({ hoursMon: null, hoursTue: 2 });
    await act(async () => writes[1]());
});

it("formularz zapisuje pustkę, właściciela, termin i status bez pozostałych godzin", async () => {
    MainSetup.personsEnviRepository.items.push({ ...owner, id: 2, name: "Adam" } as any);
    const { rows, tasks } = treeData();
    Object.assign(tasks[0], { description: "Opis", hoursMon: 3, hoursTue: 2 });
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValueOnce(rows).mockResolvedValueOnce(tasks[0]).mockResolvedValue([]);
    render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    fireEvent.change(await edit("Pierwsze"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Szacowany czas [h]"), { target: { value: "" } });
    fireEvent.change(document.querySelector('.ui-modal [placeholder="PO"]')!, { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Termin"), { target: { value: "2030-07-14" } });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "Zrobione" } });
    const person = screen.getByPlaceholderText("-- Wybierz osobę --");
    fireEvent.focus(person);
    fireEvent.change(person, { target: { value: "Adam" } });
    fireEvent.click(await screen.findByRole("option", { name: /Adam/ }));
    await submitModal();
    const body = JSON.parse(String(transport.mock.calls[1][1].body));
    expect(body._fieldsToUpdate.sort()).toEqual(["deadline", "description", "estimatedHours", "hoursMon", "ownerId", "status"]);
    expect(body).toMatchObject({ description: "", estimatedHours: null, hoursMon: null, _owner: { id: 2 }, status: "Zrobione" });
    expect(body.deadline).toContain("2030-07-14");
    expect(body).not.toHaveProperty("hoursTue");
});

it("tylko faktyczna zmiana sprawy wskazuje caseId dla walidatora", () => {
    const item = treeData().tasks[0] as any;
    const target = { ...item._parent, id: 99 };
    const edit = dirtyTaskEdit(item, { _case: target }, ["_case"]);
    expect(edit.fields).toEqual(["caseId"]);
    expect(edit.payload).toMatchObject({ _case: target });
    expect(edit.changes({ ...item, _parent: target })).toEqual({ _parent: target });
    expect(dirtyTaskEdit(item, { _case: { ...item._parent } }, ["_case"]).fields).toEqual([]);
});

it("nowe zadanie nadal wysyła cały formularz", async () => {
    const restore = isolateRepositories(tasksGlobalRepository);
    const { caseItem } = treeData();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ blocked: false })));
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue({ id: 50 });
    try {
        render(<MemoryRouter><TaskAddNewModalButton modalProps={{ onAddNew: vi.fn(), contextData: caseItem }} /></MemoryRouter>);
        fireEvent.click(screen.getByText("Dodaj zadanie"));
        fireEvent.change(await screen.findByPlaceholderText("Podaj nazwę"), { target: { value: "Nowe zadanie" } });
        await submitModal();
        const [, options] = transport.mock.calls.find(([url]) => url.endsWith("/task"))!;
        expect(options.method).toBe("POST");
        const body = JSON.parse(String(options.body));
        expect(body).toMatchObject({ name: "Nowe zadanie", _case: { id: 20 }, _owner: { id: 1 }, description: "" });
        expect(body).toHaveProperty("hoursFri");
        expect(body).not.toHaveProperty("_fieldsToUpdate");
    } finally { restore(); }
});

it("zmiana sprawy w GeneralModal wysyła caseId i ignoruje stare pola odpowiedzi", async () => {
    const item = treeData().tasks[0] as any;
    const target = { ...item._parent, id: 99 };
    scrumTasksRepository.currentItems = [item];
    scrumTasksRepository.items = [item];
    // Produkcyjne okno nie ma selektora sprawy. Symulujemy wybór przez API formularza.
    function WithCase(props: React.ComponentProps<typeof TaskGlobalModalBody>) {
        const { setValue } = useFormContext();
        return <><TaskGlobalModalBody {...props} />
            <button type="button" onClick={() => setValue("_case", target, { shouldDirty: true })}>Inna sprawa</button>
        </>;
    }
    const onEdit = vi.fn();
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async () => {
        scrumTasksRepository.items = [{ ...item, estimatedHours: 6 }];
        return { ...item, _parent: target, estimatedHours: 1 };
    });
    render(<MemoryRouter><GeneralModal show isEditing title="Zadanie" onClose={vi.fn()} onEdit={onEdit}
        repository={scrumTasksRepository} dirtyEdit={dirtyTaskEdit} ModalBodyComponent={WithCase}
        modalBodyProps={{ initialData: item, isEditing: true }} /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Inna sprawa"));
    const submit = screen.getByText("Zatwierdź");
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    await waitFor(() => expect(onEdit).toHaveBeenCalled());
    expect(JSON.parse(String(transport.mock.calls[0][1].body))).toMatchObject({ _fieldsToUpdate: ["caseId"], _case: { id: 99 } });
    expect(onEdit.mock.calls[0][0]).toEqual({ id: 1, _parent: target });
    expect(scrumTasksRepository.items[0].estimatedHours).toBe(6);
});

it("P1-N1 i P1-5: odpowiedź osoby po zapisie w Sprincie i odczycie pełnego drzewa", async () => {
    const { rows, tasks } = treeData();
    const writes: RequestInit[] = [];
    let release!: () => void;
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (_, options) => {
        if (options.method !== "PUT") return structuredClone(rows);
        writes.push(options);
        Object.assign(tasks[0], JSON.parse(String(options.body)));
        const snapshot = structuredClone(tasks[0]);
        if (writes.length === 1) return new Promise(resolve => { release = () => resolve(snapshot); });
        return snapshot;
    });
    render(<MemoryRouter><MyTasksTab /><ContractTreePanel contract={contract as any} /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText("Pierwsze")).toHaveLength(2));
    setEstimate(4);
    fireEvent.click(screen.getAllByText("Pierwsze")[1]);
    fireEvent.click(icon("pencil")!);
    fireEvent.change(await screen.findByLabelText("Szacowany czas [h]"), { target: { value: "6" } });
    await submitModal();
    await screen.findByText("6 h");
    fireEvent.click(screen.getByText("Pełne"));
    await waitFor(() => expect(screen.getAllByText("6 h")).toHaveLength(2));
    await act(async () => release());
    expect(scrumMyTasksRepository.items[0].estimatedHours).toBe(6);
    const row = firstTask(0);
    fireEvent.click(row.querySelector(".scrum-task-name")!);
    fireEvent.click(icon("pencil", row.closest(".ui-row")!)!);
    fireEvent.change(await screen.findByPlaceholderText("Dodaj komentarz"), { target: { value: "Tylko komentarz" } });
    await submitModal();
    expectComment(writes[2]);
    expect(tasks[0].estimatedHours).toBe(6);
});

it.each([false, true])("wydanie: korekta godzin po utracie odpowiedzi, komentarz %s", async comment => {
    const { transport } = sprint();
    const notes = await edit("Pierwsze");
    const hours = screen.getByLabelText("Szacowany czas [h]");
    fireEvent.change(hours, { target: { value: "4" } });
    transport.mockRejectedValueOnce(new Error("Utracona odpowiedź"));
    const submit = screen.getByRole("button", { name: "Zatwierdź" });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    await screen.findByText(/Utracona odpowiedź/);
    fireEvent.change(hours, { target: { value: "1" } });
    if (comment) fireEvent.change(notes, { target: { value: "Korekta" } });
    await submitModal();
    const writes = transport.mock.calls.filter(([, o]) => o.method === "PUT");
    expect(writes).toHaveLength(2);
    const body = JSON.parse(String(writes[1][1].body));
    expect(body.estimatedHours).toBe(1);
    expect(body._fieldsToUpdate.sort()).toEqual(comment ? ["description", "estimatedHours"] : ["estimatedHours"]);
});

it.each(["komentarz", "wybór"])("wydanie: zadanie bez terminu, statusu i właściciela – %s", async mode => {
    const { rows, tasks } = treeData();
    Object.assign(tasks[0], { status: "", _owner: { name: "", surname: "", email: "" } });
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValueOnce(rows).mockResolvedValueOnce(tasks[0]).mockResolvedValue([]);
    render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    const notes = await edit("Pierwsze");
    const date = screen.getByLabelText("Termin");
    const status = screen.getByLabelText("Status");
    const person = screen.getByPlaceholderText("-- Wybierz osobę --");
    expect(date).toHaveValue("");
    expect(status).toHaveValue("");
    expect(person).toHaveValue("");
    await waitFor(() => expect(screen.getByRole("button", { name: "Zatwierdź" })).toBeEnabled());
    if (mode === "komentarz") {
        fireEvent.change(notes, { target: { value: "Korekta" } });
    } else {
        fireEvent.change(date, { target: { value: new Date().toISOString().slice(0, 10) } });
        fireEvent.change(status, { target: { value: MainSetup.TaskStatus.BACKLOG } });
        fireEvent.focus(person);
        fireEvent.change(person, { target: { value: "Jan" } });
        fireEvent.click(await screen.findByRole("option", { name: /Jan/ }));
    }
    await submitModal();
    const body = JSON.parse(String(transport.mock.calls[1][1].body));
    expect(body._fieldsToUpdate.sort()).toEqual(mode === "komentarz" ? ["description"] : ["deadline", "ownerId", "status"]);
});

it("wydanie: ponowienie odczytu osoby po wyłączeniu pełnego drzewa zachowuje filtr", async () => {
    const { rows } = treeData();
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(rows);
    render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    await screen.findByText("Pierwsze");
    fireEvent.click(screen.getByText("Filtruj umowę"));
    await screen.findByText("Pierwsze");
    fireEvent.click(screen.getByText("Pełne"));
    await screen.findByText("Pierwsze");
    transport.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(screen.getByText("Pełne"));
    const retry = await screen.findByRole("button", { name: "Spróbuj ponownie" });
    expect(screen.queryByText("Pierwsze")).toBeNull();
    fireEvent.click(retry);
    await screen.findByText("Pierwsze");
    expect(JSON.parse(String(transport.mock.calls[4][1].body)).orConditions[0]).toMatchObject({
        _owner: { id: owner.id }, _contract: { id: contract.id },
    });
});

it("wydanie: błąd zapisu i potem onEdit zachowują oba pola przy korekcie", async () => {
    const item = treeData().tasks[0] as any;
    scrumTasksRepository.currentItems = [item];
    scrumTasksRepository.items = [item];
    const onEdit = vi.fn().mockRejectedValueOnce(new Error("Błąd po zapisie"));
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry")
        .mockRejectedValueOnce(new Error("Brak połączenia")).mockResolvedValue(item);
    render(<MemoryRouter><GeneralModal show isEditing title="Zadanie" onClose={vi.fn()} onEdit={onEdit}
        repository={scrumTasksRepository} dirtyEdit={dirtyTaskEdit} ModalBodyComponent={TaskGlobalModalBody}
        modalBodyProps={{ initialData: item, isEditing: true }} /></MemoryRouter>);
    const hours = screen.getByLabelText("Szacowany czas [h]");
    const notes = screen.getByPlaceholderText("Dodaj komentarz");
    const submit = screen.getByRole("button", { name: "Zatwierdź" });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.change(hours, { target: { value: "4" } });
    fireEvent.click(submit);
    await screen.findByText(/Brak połączenia/);
    fireEvent.change(hours, { target: { value: "1" } });
    fireEvent.change(notes, { target: { value: "Komentarz" } });
    fireEvent.click(submit);
    await screen.findByText(/Błąd po zapisie/);
    fireEvent.change(notes, { target: { value: "" } });
    fireEvent.click(submit);
    await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(2));
    const body = JSON.parse(String(transport.mock.calls[2][1].body));
    expect(body._fieldsToUpdate.sort()).toEqual(["description", "estimatedHours"]);
    expect(body).toMatchObject({ description: "", estimatedHours: 1 });
});

it("wydanie: wyczyszczenie istniejącego terminu blokuje zatwierdzenie", async () => {
    const { rows, tasks } = treeData();
    Object.assign(tasks[0], { deadline: "2030-07-14" });
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(rows);
    render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    await edit("Pierwsze");
    const submit = screen.getByRole("button", { name: "Zatwierdź" });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.change(screen.getByLabelText("Termin"), { target: { value: "" } });
    await waitFor(() => expect(submit).toBeDisabled());
});

it("wydanie: spóźniony błąd odczytu poprzedniej osoby nie zasłania bieżących zadań", async () => {
    vi.mocked(MainSetup.isRoleAllowed).mockReturnValue(true);
    vi.spyOn(ScrumboardApi, "getPersons").mockResolvedValue([{ ...owner, id: 2, name: "Adam" }] as any);
    let fail!: () => void;
    vi.spyOn(ToolsFetch, "fetchWithRetry")
        .mockImplementationOnce(() => new Promise((_, reject) => { fail = () => reject(new Error("offline")); }))
        .mockResolvedValue(treeData().rows);
    render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Adam Test"));
    await screen.findByText("Pierwsze");
    await act(async () => fail());
    expect(screen.queryByText("Spróbuj ponownie")).toBeNull();
    expect(screen.getByText("Pierwsze")).toBeInTheDocument();
});

it("wydanie: cofnięcie terminu po błędzie wysyła jawne null", async () => {
    const { transport } = sprint();
    await edit("Pierwsze");
    const date = screen.getByLabelText("Termin");
    fireEvent.change(date, { target: { value: "2030-07-14" } });
    transport.mockRejectedValueOnce(new Error("Utracona odpowiedź"));
    const submit = screen.getByRole("button", { name: "Zatwierdź" });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    await screen.findByText(/Utracona odpowiedź/);
    fireEvent.change(date, { target: { value: "" } });
    await submitModal();
    expect(JSON.parse(String(transport.mock.calls[2][1].body))).toMatchObject({
        _fieldsToUpdate: ["deadline"], deadline: null,
    });
});

it.each([false, true])("wydanie: usunięcie właściciela po utracie odpowiedzi nie udaje zapisu, komentarz %s", async comment => {
    const { rows, tasks } = treeData();
    Object.assign(tasks[0], { _owner: { name: "", surname: "", email: "" } });
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValueOnce(rows)
        .mockRejectedValueOnce(new Error("Utracona odpowiedź")).mockResolvedValueOnce(tasks[0]).mockResolvedValue([]);
    render(<MemoryRouter><MyTasksTab /></MemoryRouter>);
    const notes = await edit("Pierwsze");
    const person = screen.getByPlaceholderText("-- Wybierz osobę --");
    const pick = async () => {
        fireEvent.focus(person);
        fireEvent.change(person, { target: { value: "Jan" } });
        fireEvent.click(await screen.findByRole("option", { name: /Jan/ }));
    };
    const submit = screen.getByRole("button", { name: "Zatwierdź" });
    const puts = () => transport.mock.calls.filter(([, o]) => o.method === "PUT");
    await pick();
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    await screen.findByText(/Utracona odpowiedź/);
    fireEvent.change(person, { target: { value: "" } });
    if (comment) fireEvent.change(notes, { target: { value: "Korekta" } });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    await screen.findByText(/Wskaż właściciela zadania/);
    expect(puts()).toHaveLength(1);
    await pick();
    await submitModal();
    expect(puts()).toHaveLength(2);
    expect(JSON.parse(String(puts()[1][1].body))._fieldsToUpdate.sort()).toEqual(comment ? ["description", "ownerId"] : ["ownerId"]);
});
