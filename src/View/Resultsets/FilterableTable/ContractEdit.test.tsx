import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import MainSetup from "../../../React/MainSetupReact";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import { ContractMainViewTabs } from "../../../Contracts/ContractsList/ContractDetails/ContractMainViewTabs";
import { useContractDetails } from "../../../Contracts/ContractsList/ContractDetails/ContractDetailsContext";
import FilterableTable from "./FilterableTable";
import { items, repository } from "./tests/table";
import { submitModal } from "./tests/actions";

vi.mock("../../../Contracts/ContractsList/ContractDetails/Meetings/Meetings", () => ({ default: () => null }));
vi.mock("../../../Contracts/ContractsList/ContractDetails/ContractOtherDetails", () => ({
    default: function Details() {
        const { contractsRepository } = useContractDetails();
        return <button onClick={() => { contractsRepository!.currentItems = []; }}>Utrata wyboru</button>;
    },
}));
vi.mock("../../../Mailboxes/MailboxStatus", () => ({ MailboxesSection: () => null, useMailboxConfirmation: () => ({}) }));

afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

it.each([1, 2])("po błędzie sieci szczegóły umowy 2 ponawiają odczyt i sprawdzają ID %i", async id => {
    vi.spyOn(MainSetup, "isRoleAllowed").mockReturnValue(false);
    vi.spyOn(ToolsFetch, "sendClientErrorReport").mockResolvedValue(undefined);
    const contract = { id, name: "Umowa po ponowieniu", number: "B" };
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValue([contract]);
    render(<MemoryRouter initialEntries={["/contract/2"]}>
        <Routes><Route path="/contract/:id" element={<ContractMainViewTabs />} /></Routes>
    </MemoryRouter>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się pobrać danych umowy");
    expect(screen.queryByText("Ładuję dane...")).toBeNull();
    expect(screen.queryByText(contract.name)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ponów odczyt" }));
    if (id === 2) {
        fireEvent.click(await screen.findByText(contract.name));
        expect(await screen.findByPlaceholderText("Podaj nazwę")).toHaveValue(contract.name);
    } else {
        await screen.findByText("Nie znaleziono umowy o podanym ID.");
        expect(screen.queryByText(contract.name)).toBeNull();
        expect(screen.queryByPlaceholderText("Podaj nazwę")).toBeNull();
    }
    expect(transport).toHaveBeenCalledTimes(2);
    for (const [url, options] of transport.mock.calls) {
        expect(url).toBe(MainSetup.serverUrl + "contracts");
        expect(options.method).toBe("POST");
        expect(JSON.parse(String(options.body))).toEqual({ orConditions: [{ id: "2" }] });
    }
});

it.each(["link", "obcy stan", "adres", "utrata wyboru", "błędna odpowiedź"])("edycja nazwy umowy B – %s", async mode => {
    vi.spyOn(MainSetup, "isRoleAllowed").mockReturnValue(false);
    vi.spyOn(ToolsFetch, "sendClientErrorReport").mockImplementation(vi.fn());
    const contract = { id: mode === "błędna odpowiedź" ? 1 : 2, name: "Umowa z serwera", number: "B" };
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (_, options) =>
        options.method === "PUT" ? { ...contract, name: "Nowa nazwa umowy" } : [contract]);
    const repo = repository(items(1, 2));
    const entry = mode === "obcy stan"
        ? { pathname: "/contract/2", state: { repository: { items: repo.items, currentItems: items(1) } } }
        : mode === "link" ? "/" : "/contract/2";
    render(<MemoryRouter initialEntries={[entry]}>
        <Routes>
            <Route path="/" element={<FilterableTable id="contractsTest" repository={repo} initialObjects={repo.items}
                appearance="ps" selectedObjectRoute="/contract/" tableStructure={[{ objectAttributeToShow: "name" }]} />} />
            <Route path="/contract/:id" element={<ContractMainViewTabs />} />
        </Routes>
    </MemoryRouter>);
    if (mode === "link") {
        fireEvent.click(screen.getByText("Wpis 1"));
        fireEvent.click(screen.getByLabelText("Szczegóły wiersza 2"));
        expect(repo.currentItems).toEqual(items(1));
    }
    const writes = () => transport.mock.calls.filter(([, options]) => options.method === "PUT");
    if (mode === "błędna odpowiedź") {
        await screen.findByText("Nie znaleziono umowy o podanym ID.");
        expect(screen.queryByText(contract.name)).toBeNull();
        return;
    }
    fireEvent.click(await screen.findByText(contract.name));
    fireEvent.change(await screen.findByPlaceholderText("Podaj nazwę"), { target: { value: "Nowa nazwa umowy" } });
    if (mode === "utrata wyboru") {
        fireEvent.click(screen.getByText("Utrata wyboru"));
        const save = await screen.findByRole("button", { name: /Zatwierdź/ });
        await waitFor(() => expect(save).toBeEnabled());
        fireEvent.click(save);
        await screen.findByText(/Niezgodne ID umowy/);
        expect(writes()).toHaveLength(0);
        return;
    }
    await submitModal();
    expect(writes()).toHaveLength(1);
    const [[url, options]] = writes();
    expect(url).toBe(MainSetup.serverUrl + "contract/2");
    expect(JSON.parse(String(options.body))).toMatchObject({
        id: 2, name: "Nowa nazwa umowy", _originalData: contract, _fieldsToUpdate: ["name"],
    });
});
