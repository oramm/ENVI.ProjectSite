import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import MainSetup from "../../../React/MainSetupReact";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import { ContractMainViewTabs } from "./ContractMainViewTabs";
import { useContractDetails } from "./ContractDetailsContext";

// Przeniesione z front-tailwind eaa8423e (HOTFIX P0.2). Na masterze nie ma linku PS w tabeli,
// więc "inną umowę" podaje stan nawigacji w tej postaci, w jakiej przekazuje go dwuklik w wiersz.
vi.mock("./Meetings/Meetings", () => ({ default: () => null }));
vi.mock("./Tasks/Tasks", () => ({ default: () => null }));
vi.mock("./ContractOtherDetails", () => ({
    default: function Details() {
        const { contractsRepository } = useContractDetails();
        return <button onClick={() => { contractsRepository!.currentItems = []; }}>Utrata wyboru</button>;
    },
}));
vi.mock("../../../Mailboxes/MailboxStatus", () => ({ MailboxesSection: () => null, useMailboxConfirmation: () => ({}) }));

afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

const contractA = { id: 1, name: "Umowa A", number: "A" };

it.each(["stan nawigacji z umową A", "adres bez stanu", "utrata wyboru", "błędna odpowiedź"])("edycja nazwy umowy B – %s", async mode => {
    vi.spyOn(MainSetup, "isRoleAllowed").mockReturnValue(false);
    vi.spyOn(ToolsFetch, "sendClientErrorReport").mockImplementation(vi.fn());
    const contract = { id: mode === "błędna odpowiedź" ? 1 : 2, name: "Umowa z serwera", number: "B" };
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (_, options) =>
        options?.method === "PUT" ? { ...contract, name: "Nowa nazwa umowy" } : [contract]);
    const entry = mode === "stan nawigacji z umową A"
        ? { pathname: "/contract/2", state: { repository: { items: [contractA, contract], currentItems: [contractA] } } }
        : "/contract/2";
    render(<MemoryRouter initialEntries={[entry]}>
        <Routes>
            <Route path="/contract/:id" element={<ContractMainViewTabs />} />
        </Routes>
    </MemoryRouter>);
    const writes = () => transport.mock.calls.filter(([, options]) => options?.method === "PUT");
    if (mode === "błędna odpowiedź") {
        await screen.findByText("Nie znaleziono umowy o podanym ID.");
        expect(screen.queryByText(contract.name)).toBeNull();
        return;
    }
    fireEvent.click(await screen.findByText(contract.name));
    fireEvent.change(await screen.findByPlaceholderText("Podaj nazwę"), { target: { value: "Nowa nazwa umowy" } });
    const save = await screen.findByRole("button", { name: /Zatwierdź/ });
    await waitFor(() => expect(save).toBeEnabled());
    if (mode === "utrata wyboru") {
        fireEvent.click(screen.getByText("Utrata wyboru"));
        fireEvent.click(save);
        await screen.findByText(/Niezgodne ID umowy/);
        expect(writes()).toHaveLength(0);
        return;
    }
    fireEvent.click(save);
    await waitFor(() => expect(save).not.toBeInTheDocument());
    expect(writes()).toHaveLength(1);
    const [[url, options]] = writes();
    expect(url).toBe(MainSetup.serverUrl + "contract/2");
    expect(JSON.parse(String(options!.body))).toMatchObject({
        id: 2, name: "Nowa nazwa umowy", _originalData: contract, _fieldsToUpdate: ["name"],
    });
});
