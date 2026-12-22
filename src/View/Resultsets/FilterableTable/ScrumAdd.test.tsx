import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import MainSetup from "../../../React/MainSetupReact";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import ContractTreePanel from "../../../Scrumboard/CurrentSprint/ContractTreePanel";
import MyTasksTab from "../../../Scrumboard/MyTasks/MyTasksTab";
import { scrumTasksRepository, scrumMyTasksRepository } from "../../../Scrumboard/ScrumboardController";
import { casesRepository, tasksGlobalRepository } from "../../../TasksGlobal/TasksGlobalController";
import { confirmDelete } from "./tests/actions";
import { isolateRepositories } from "./tests/table";

vi.mock("../../../Mailboxes/MailboxStatus", () => ({ MailboxesSection: () => null, useMailboxConfirmation: () => ({}) }));
vi.mock("../../../Scrumboard/MyTasks/MyTasksFilterPanel", () => ({
    default: ({ toggles }: any) => <button onClick={() => toggles.setFullTree(!toggles.fullTree)}>Pełne</button>,
}));
vi.mock("../../Modals/GeneralModalButtons", async importOriginal => ({
    ...await importOriginal<typeof import("../../Modals/GeneralModalButtons")>(),
    GeneralAddNewModalButton: ({ modalProps, buttonProps }: any) =>
        <button onClick={async () => {
            const parent = modalProps.contextData;
            const data = buttonProps.buttonCaption === "Dodaj zadanie"
                ? { name: "Późniejsze zadanie", _case: parent, _owner: { id: 1 } }
                : { name: "Podsprawa", parentCaseId: parent.id, _parent: parent._parent };
            modalProps.onAddNew(await modalProps.repository.addNewItem(data));
        }}>
            {buttonProps.buttonCaption}
        </button>,
}));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); sessionStorage.clear(); });

it.each(["sprint", "moje", "pełne", "późniejsze zadanie"])("podsprawa i niezależne zadanie z ID 42 – %s", async mode => {
    const repo = mode === "sprint" ? scrumTasksRepository : scrumMyTasksRepository;
    const restore = isolateRepositories(repo, casesRepository, tasksGlobalRepository);
    vi.spyOn(MainSetup, "getCurrentUserAsPerson").mockReturnValue({ id: 1 } as any);
    vi.spyOn(MainSetup, "isRoleAllowed").mockReturnValue(false);
    const contract = { id: 7, ourId: "IK7", status: MainSetup.ContractStatuses.IN_PROGRESS };
    const milestone = { id: 10, _contract: contract, _type: { id: 5, name: "Etap" }, _dates: [] };
    const caseItem = { id: 20, _parent: milestone, _type: { id: 7, isUniquePerMilestone: true, _allowsSubCases: true },
        _typeFolderNumber_TypeName_Number_Name: "Rodzic" };
    const child = { ...caseItem, id: 42, parentCaseId: 20, name: "Podsprawa", _typeFolderNumber_TypeName_Number_Name: "Podsprawa" };
    const task = { id: 42, name: "Niezależne zadanie", status: "W trakcie", estimatedHours: 1, _owner: { id: 1 } };
    const later = { ...task, id: 43, name: "Późniejsze zadanie", _parent: child };
    let hasLater = false;
    const conditions: { _owner?: { id: number }; contractId?: number }[] = [];
    let added = false;
    let deleted = false;
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (url, options) => {
        if (url.endsWith("/contractsWithChildren")) {
            const condition = JSON.parse(String(options.body)).orConditions[0];
            conditions.push(condition);
            const owner = condition._owner?.id;
            const visible = (t: typeof task) => !owner || t._owner.id === owner;
            const tasks = deleted ? [] : [{ ...task }].filter(visible);
            const childTasks = hasLater ? [{ ...later }].filter(visible) : [];
            if (owner && !tasks.length && !childTasks.length) return [];
            const subCasesWithTasks = added && (!owner || childTasks.length) ? [{ caseItem: child, tasks: childTasks }] : [];
            const casesWithTasks = [{ caseItem, tasks, subCasesWithTasks }];
            return [{ id: 7, contract, milestonesWithCases: [{ milestone, casesWithTasks }] }];
        }
        if (options.method === "PUT") {
            task.estimatedHours = 4;
            return { estimatedHours: 4 };
        }
        if (url.endsWith("/task")) {
            hasLater = true;
            return later;
        }
        added = true;
        return child;
    });
    const remove = vi.fn(async (_url: string, _options: RequestInit) => {
        if (_url.endsWith("/case/42")) added = false;
        if (_url.endsWith("/task/42")) deleted = true;
        return Response.json({});
    });
    vi.stubGlobal("fetch", (url: string, options: RequestInit) => options.method === "DELETE"
        ? remove(url, options) : Promise.resolve(Response.json({ blocked: false })));
    try {
        render(<MemoryRouter>{mode === "sprint" ? <ContractTreePanel contract={contract as any} /> : <MyTasksTab />}</MemoryRouter>);
        const toggle = () => fireEvent.click(screen.getByText("Pełne"));
        await screen.findByText("Sprawa: Rodzic");
        if (mode === "pełne") toggle();
        fireEvent.click(await screen.findByText("Sprawa: Rodzic"));
        fireEvent.click(screen.getByText("Dodaj podsprawę"));
        if (mode === "moje" || mode === "późniejsze zadanie") {
            await waitFor(() => expect(conditions).toHaveLength(2));
            expect(conditions).toEqual(Array(2).fill({ _owner: { id: 1 }, statusType: "active" }));
            expect(screen.queryByText("Sprawa: Podsprawa")).toBeNull();
            expect(repo.items).toEqual([task]);
            toggle();
        }
        await screen.findByText("Sprawa: Podsprawa");
        expect(conditions.filter(condition => condition.contractId)).toEqual(
            Array(mode === "pełne" || mode === "sprint" ? 2 : 1).fill(expect.objectContaining({ contractId: 7 })),
        );
        if (mode === "późniejsze zadanie") {
            fireEvent.click(screen.getByText("Sprawa: Podsprawa"));
            fireEvent.click(screen.getByText("Dodaj zadanie"));
            await screen.findByText(later.name);
            const create = transport.mock.calls.find(([url]) => url.endsWith("/task"))!;
            expect(JSON.parse(String(create[1].body))).toMatchObject({ _case: { id: 42 }, _owner: { id: 1 } });
            toggle();
            expect(await screen.findByText("Sprawa: Podsprawa")).toBeInTheDocument();
            expect(document.getElementById("subcase42_contract7")).toHaveTextContent(later.name);
            expect(repo.items.map(item => item.id)).toEqual([42, 43]);
            return;
        }
        expect(repo.items).toEqual([task]);
        fireEvent.click(screen.getByTitle("Kliknij, aby edytować szac. czas"));
        const input = screen.getByDisplayValue("1");
        fireEvent.change(input, { target: { value: "4" } });
        fireEvent.blur(input);
        await screen.findByText("4 h");
        const writes = transport.mock.calls.filter(([, options]) => options.method === "PUT");
        expect(writes).toHaveLength(1);
        expect(writes[0][0]).toBe(MainSetup.serverUrl + "scrumboard/task/42/hours");
        expect(JSON.parse(String(writes[0][1].body))).toEqual({ estimatedHours: 4 });
        if (mode !== "sprint") {
            const reads = conditions.length;
            toggle();
            expect(await screen.findByText("4 h")).toBeInTheDocument();
            expect(screen.queryByText("Sprawa: Podsprawa")).toBeNull();
            toggle();
            await screen.findByText("Sprawa: Podsprawa");
            expect(conditions).toHaveLength(reads + 2);
        }
        fireEvent.click(screen.getByText("Sprawa: Podsprawa"));
        await confirmDelete(document.getElementById("subcase42_contract7")!);
        await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
        expect(remove.mock.calls[0][0]).toBe(MainSetup.serverUrl + "case/42");
        expect(remove.mock.calls[0][1].method).toBe("DELETE");
        expect(JSON.parse(String(remove.mock.calls[0][1].body))).toMatchObject({ id: 42, name: child.name });
        fireEvent.click(screen.getByText(task.name));
        await confirmDelete();
        expect(remove).toHaveBeenCalledTimes(2);
        expect(remove.mock.calls[1][0]).toBe(MainSetup.serverUrl + "task/42");
        expect(JSON.parse(String(remove.mock.calls[1][1].body))).toMatchObject({ id: 42, name: task.name });
    } finally {
        restore();
    }
});
