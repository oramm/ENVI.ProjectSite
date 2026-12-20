import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MainSetup from "../../../React/MainSetupReact";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import ContractTreePanel from "../../../Scrumboard/CurrentSprint/ContractTreePanel";
import { scrumTasksRepository } from "../../../Scrumboard/ScrumboardController";
import { casesRepository } from "../../../TasksGlobal/TasksGlobalController";
import { icon, submitModal } from "./tests/actions";
import { isolateRepositories } from "./tests/table";

vi.mock("../../../Mailboxes/MailboxStatus", () => ({ MailboxesSection: () => null, useMailboxConfirmation: () => ({}) }));

const owner = { id: 1, name: "Jan", surname: "Test", email: "jan@example.org" };
const contract = { id: 7, ourId: "IK7", status: MainSetup.ContractStatuses.IN_PROGRESS };

beforeEach(() => {
    const people = MainSetup.personsEnviRepository;
    MainSetup.personsEnviRepository = { items: [owner] } as typeof people;
    const restore = isolateRepositories(scrumTasksRepository, casesRepository);
    vi.spyOn(MainSetup, "getCurrentUserAsPerson").mockReturnValue(owner as any);
    vi.spyOn(ToolsFetch, "sendClientErrorReport").mockResolvedValue(undefined);
    return () => { MainSetup.personsEnviRepository = people; restore(); };
});
afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

function sprint() {
    const milestone = { id: 10, _contract: contract, _type: { id: 5, name: "Etap" }, _dates: [] };
    const caseItem = { id: 20, _parent: milestone, _type: { id: 7, isUniquePerMilestone: true },
        status: "W trakcie", description: "", _typeFolderNumber_TypeName_Number_Name: "Rodzic" };
    const tasks = ["Pierwsze", "Drugie"].map((name, i) => ({
        id: i + 1, name, _parent: caseItem, _owner: owner, status: "W trakcie", description: "", estimatedHours: 1,
    }));
    const rows = [{ id: 7, contract, milestonesWithCases: [{ milestone, casesWithTasks: [{ caseItem, tasks }] }] }];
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
    render(<MemoryRouter><ContractTreePanel contract={contract as any} /></MemoryRouter>);
    return { tasks, caseItem, transport, refresh: async () => {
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
