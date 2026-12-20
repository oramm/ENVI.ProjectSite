import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import MainSetup from "../React/MainSetupReact";
import ToolsFetch from "../React/Tools/ToolsFetch";
import ContractTreePanel from "./CurrentSprint/ContractTreePanel";
import MyTasksTab from "./MyTasks/MyTasksTab";
import { scrumTasksRepository, scrumMyTasksRepository } from "./ScrumboardController";
import { casesRepository } from "../TasksGlobal/TasksGlobalController";

// Przeniesione z front-tailwind e52e45d3 (HOTFIX P0.1), helpery testowe gałęzi wstawione lokalnie.
vi.mock("../Mailboxes/MailboxStatus", () => ({ MailboxesSection: () => null, useMailboxConfirmation: () => ({}) }));
vi.mock("./MyTasks/MyTasksFilterPanel", () => ({ default: () => null }));
vi.mock("../View/Modals/GeneralModalButtons", async importOriginal => ({
    ...await importOriginal<typeof import("../View/Modals/GeneralModalButtons")>(),
    GeneralAddNewModalButton: ({ modalProps, buttonProps }: any) =>
        <button onClick={async () => modalProps.onAddNew(await modalProps.repository.addNewItem({
            name: "Podsprawa", parentCaseId: modalProps.contextData.id, _parent: modalProps.contextData._parent,
        }))}>
            {buttonProps.buttonCaption}
        </button>,
}));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); sessionStorage.clear(); });

const icon = (name: string, root: ParentNode = document) => root.querySelector('[data-icon="' + name + '"]');

async function confirmDelete(root: ParentNode = document) {
    fireEvent.click((icon("ellipsis-vertical", root) ?? icon("ellipsis", root))!);
    fireEvent.click(icon("trash", root)!);
    const ok = await screen.findByText("Ok");
    await act(async () => { fireEvent.click(ok); });
}

function isolateRepositories(...repos: { items: any[]; currentItems: any[] }[]) {
    const saved = repos.map(repo => ({ repo, items: repo.items, currentItems: repo.currentItems }));
    for (const repo of repos) {
        repo.items = [];
        repo.currentItems = [];
    }
    return () => {
        for (const { repo, items, currentItems } of saved) Object.assign(repo, { items, currentItems });
    };
}

it.each(["sprint", "moje"])("podsprawa i niezależne zadanie z ID 42 – %s", async mode => {
    const repo = mode === "sprint" ? scrumTasksRepository : scrumMyTasksRepository;
    const restore = isolateRepositories(repo, casesRepository);
    vi.spyOn(MainSetup, "getCurrentUserAsPerson").mockReturnValue({ id: 1 } as any);
    vi.spyOn(MainSetup, "isRoleAllowed").mockReturnValue(false);
    const contract = { id: 7, ourId: "IK7", status: MainSetup.ContractStatuses.IN_PROGRESS };
    const milestone = { id: 10, _contract: contract, _type: { id: 5, name: "Etap" }, _dates: [] };
    const caseItem = { id: 20, _parent: milestone, _type: { id: 7, isUniquePerMilestone: true, _allowsSubCases: true },
        _typeFolderNumber_TypeName_Number_Name: "Rodzic" };
    const child = { ...caseItem, id: 42, parentCaseId: 20, name: "Podsprawa", _typeFolderNumber_TypeName_Number_Name: "Podsprawa" };
    const task = { id: 42, name: "Niezależne zadanie", status: "W trakcie", estimatedHours: 1 };
    let added = false;
    let deleted = false;
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (url, options) => {
        if (url.endsWith("/contractsWithChildren")) {
            const subCasesWithTasks = added ? [{ caseItem: child, tasks: [] }] : [];
            const casesWithTasks = [{ caseItem, tasks: deleted ? [] : [{ ...task }], subCasesWithTasks }];
            return [{ id: 7, contract, milestonesWithCases: [{ milestone, casesWithTasks }] }];
        }
        if (options?.method === "PUT") {
            task.estimatedHours = 4;
            return { estimatedHours: 4 };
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
        fireEvent.click(await screen.findByText("Sprawa: Rodzic"));
        fireEvent.click(screen.getByText("Dodaj podsprawę"));
        await screen.findByText("Sprawa: Podsprawa");
        expect(repo.items).toEqual([task]);
        // Jedna kontrolka godzin: podsprawa nie jest wyświetlana jako zadanie.
        fireEvent.click(screen.getByTitle("Kliknij, aby edytować szac. czas"));
        const input = screen.getByDisplayValue("1");
        fireEvent.change(input, { target: { value: "4" } });
        fireEvent.blur(input);
        await screen.findByText("4 h");
        const writes = transport.mock.calls.filter(([, options]) => options?.method === "PUT");
        expect(writes).toHaveLength(1);
        expect(writes[0][0]).toBe(MainSetup.serverUrl + "scrumboard/task/42/hours");
        expect(JSON.parse(String(writes[0][1]!.body))).toEqual({ estimatedHours: 4 });
        fireEvent.click(screen.getByText("Sprawa: Podsprawa"));
        await confirmDelete(document.getElementById("subcase42_contract7")!);
        await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
        expect(remove.mock.calls[0][0]).toBe(MainSetup.serverUrl + "case/42");
        expect(remove.mock.calls[0][1].method).toBe("DELETE");
        expect(JSON.parse(String(remove.mock.calls[0][1].body))).toMatchObject({ id: 42, name: child.name });
        fireEvent.click(await screen.findByText(task.name));
        await confirmDelete();
        expect(remove).toHaveBeenCalledTimes(2);
        expect(remove.mock.calls[1][0]).toBe(MainSetup.serverUrl + "task/42");
        expect(JSON.parse(String(remove.mock.calls[1][1].body))).toMatchObject({ id: 42, name: task.name });
    } finally {
        restore();
    }
});
