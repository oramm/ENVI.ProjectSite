import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MainSetup from "../../../React/MainSetupReact";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import { isolateRepositories } from "./tests/table";
import ContractOurDetails from "../../../Contracts/ContractsList/ContractDetails/ContractOurDetails";
import ContractsSearch from "../../../Contracts/ContractsList/ContractsSearch";
import { contractsRepository, invoicesRepository } from "../../../Contracts/ContractsList/ContractsController";
import ContractsList from "../../../React/MainWindow/Content/Dashboard/UpcominigEvents/ContractsList";
import SecuritiesList from "../../../React/MainWindow/Content/Dashboard/UpcominigEvents/SecuritiesList";
import { contractsRepository as dashboard, securitiesRepository } from "../../../React/MainWindow/MainWindowController";

vi.mock("../../../Contracts/ContractsList/ContractDetails/ContractDetailsContext", () => ({
    useContractDetails: () => ({ contract: { id: 7, _lastUpdated: "2026-01-01" } }),
}));

beforeEach(() => {
    sessionStorage.clear();
    MainSetup.currentUser = { id: 1, userName: "Tester", systemRoleName: "ADMIN" } as typeof MainSetup.currentUser;
    vi.spyOn(MainSetup, "canViewInvoices").mockReturnValue(true);
    return isolateRepositories(invoicesRepository, securitiesRepository, dashboard, contractsRepository);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); sessionStorage.clear(); });

const show = (element: React.ReactElement) => render(<MemoryRouter>{element}</MemoryRouter>);

it.each([
    { name: "ContractOurDetails", element: <ContractOurDetails />, repo: invoicesRepository, label: "FV77",
        item: { id: 77, number: "FV77" } },
    { name: "SecuritiesList", element: <SecuritiesList />, repo: securitiesRepository, label: "ZN77",
        item: { id: 77, _contract: { ourId: "ZN77" } } },
])("$name przywraca wybór po opóźnionej odpowiedzi rodzica", async ({ element, repo, label, item }) => {
    const matches = (url: unknown) => String(url).endsWith(repo.actionRoutes.getRoute);
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async url => matches(url) ? [item] : []);
    const first = show(element);
    fireEvent.click(await screen.findByText(label));
    expect(repo.currentItems[0]).toBe(item);
    first.unmount();
    const fresh = { ...item };
    let finish!: () => void;
    transport.mockImplementation(async url => matches(url)
        ? new Promise(resolve => { finish = () => resolve([fresh]); }) : []);
    show(element);
    await waitFor(() => expect(finish).toBeDefined());
    await act(async () => finish());
    expect(screen.getByText(label).closest(".row")).toHaveClass("bg-primary");
    expect(repo.currentItems[0]).toBe(fresh);
});

const contract = (id: number) => ({ id, name: "Umowa " + id, ourId: "IK" + id,
    _type: { isOur: true, name: "IK" }, _project: { ourId: "P" } });

async function searchContracts() {
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async url =>
        String(url).endsWith(contractsRepository.actionRoutes.getRoute) ? [contract(11), contract(12)] : []);
    const view = show(<ContractsSearch title="Kontrakty" />);
    fireEvent.click(screen.getByText("Szukaj"));
    await screen.findByText("Umowa 11");
    expect(screen.getByText("Umowa 12")).toBeInTheDocument();
    expect(screen.getByText("Znaleziono: 2 pozycji")).toBeInTheDocument();
    return { view, transport };
}

it("ContractsSearch z pustą sesją wysyła domyślne filtry i pokazuje wszystkie wyniki", async () => {
    const { transport } = await searchContracts();
    const call = transport.mock.calls.find(([url]) => String(url).endsWith(contractsRepository.actionRoutes.getRoute));
    expect(JSON.parse(String(call![1]?.body)).orConditions).toMatchObject([{
        searchText: "", onlyMissingContractDocument: false, onlyAtypicalSettlement: false,
        fidmanIntegrationFilter: "", startDateFrom: MainSetup.ContractsFilterInitState.START_DATE_FROM,
    }]);
});

it("ContractsSearch → wybór w ContractsList → ContractsSearch zachowuje wynik i wybór", async () => {
    const { view, transport } = await searchContracts();
    fireEvent.click(screen.getByText("Umowa 12"));
    view.unmount();
    transport.mockResolvedValue([contract(41)]);
    const other = show(<ContractsList />);
    fireEvent.click(await screen.findByText("Umowa 41"));
    expect(dashboard.currentItems[0].id).toBe(41);
    other.unmount();
    await act(async () => { show(<ContractsSearch title="Kontrakty" />); });
    expect(screen.getByText("Umowa 12").closest(".row")).toHaveClass("bg-primary");
    expect(contractsRepository.currentItems[0].id).toBe(12);
});

it("jak w FT3 przy limicie pamięci zachowuje cache kontraktów i ostrzega o braku snapshotu", async () => {
    const key = "filtersableTableSnapshot_contracts";
    const cache = contractsRepository.name;
    const getItem = sessionStorage.getItem.bind(sessionStorage);
    const write = sessionStorage.setItem.bind(sessionStorage);
    vi.stubGlobal("sessionStorage", {
        getItem,
        setItem(name: string, value: string) {
            if ((name === key && getItem(cache)) || (name === cache && getItem(key)))
                throw new DOMException("Limit", "QuotaExceededError");
            write(name, value);
        },
    });
    await searchContracts();
    expect(screen.getByRole("alert")).toHaveTextContent("Zbyt dużo wyników");
    expect(sessionStorage.getItem(key)).toBeNull();
    expect(JSON.parse(sessionStorage.getItem(cache)!).items).toHaveLength(2);
});
