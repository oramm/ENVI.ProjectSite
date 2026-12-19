import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MainSetup from "../../../React/MainSetupReact";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import { isolateRepositories } from "./tests/table";
import InvoiceDetails from "../../../Erp/InvoicesList/InvoiceDetails/InvoiceDetails";
import { invoiceItemsRepository, invoicesRepository as register } from "../../../Erp/InvoicesList/InvoicesController";
import { ContractDetailsProvider } from "../../../Contracts/ContractsList/ContractDetails/ContractDetailsContext";
import { ContractMainViewTabs } from "../../../Contracts/ContractsList/ContractDetails/ContractMainViewTabs";
import ContractOurDetails from "../../../Contracts/ContractsList/ContractDetails/ContractOurDetails";
import Meetings from "../../../Contracts/ContractsList/ContractDetails/Meetings/Meetings";
import MeetingNotes from "../../../Contracts/ContractsList/ContractDetails/MeetingNotes/MeetingNotes";
import ContractsSearch from "../../../Contracts/ContractsList/ContractsSearch";
import { contractsRepository, invoicesRepository, meetingsRepository, meetingNotesRepository } from "../../../Contracts/ContractsList/ContractsController";
import ContractsList from "../../../React/MainWindow/Content/Dashboard/UpcominigEvents/ContractsList";
import SecuritiesList from "../../../React/MainWindow/Content/Dashboard/UpcominigEvents/SecuritiesList";
import { contractsRepository as dashboard, securitiesRepository } from "../../../React/MainWindow/MainWindowController";

vi.mock("../../../Contracts/ContractsList/ContractDetails/ContractMainHeader", () => ({ ContractMainHeader: () => null }));

beforeEach(() => {
    sessionStorage.clear();
    MainSetup.currentUser = { id: 1, userName: "Tester", systemRoleName: "ADMIN" } as typeof MainSetup.currentUser;
    vi.spyOn(MainSetup, "canViewInvoices").mockReturnValue(true);
    return isolateRepositories(meetingsRepository, meetingNotesRepository, register, invoiceItemsRepository, invoicesRepository, securitiesRepository, dashboard, contractsRepository);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); sessionStorage.clear(); });

const show = (element: React.ReactElement) => render(<MemoryRouter>
    <ContractDetailsProvider contract={{ id: 7, _lastUpdated: "2026-01-01" } as any}>{element}</ContractDetailsProvider>
</MemoryRouter>);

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

it("ContractsSearch → wybór w ContractsList → ContractsSearch odrzuca wynik i wybór obcego zakresu", async () => {
    const { view, transport } = await searchContracts();
    fireEvent.click(screen.getByText("Umowa 12"));
    view.unmount();
    transport.mockResolvedValue([contract(41)]);
    const other = show(<ContractsList />);
    fireEvent.click(await screen.findByText("Umowa 41"));
    expect(dashboard.currentItems[0].id).toBe(41);
    other.unmount();
    await act(async () => { show(<ContractsSearch title="Kontrakty" />); });
    expect(screen.queryByText(/Umowa (12|41)/)).toBeNull();
    expect(contractsRepository.currentItems).toEqual([]);
    expect(contractsRepository.items).toEqual([]);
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

vi.mock("../../../Erp/InvoicesList/Modals/InvoiceModalButtons", () => ({
    ActionButton: () => null, CopyButton: () => null, InvoiceEditModalButton: () => null,
    InvoiceAddNewModalButton: ({ modalProps }: any) => <button onClick={modalProps.onAddNew}>Dodaj FV</button>,
}));

it("callback dodania faktury odświeża wiersze i licznik, zachowując wybór", async () => {
    const fresh = { id: 77, number: "FV77" };
    let loads = 0;
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async url =>
        !String(url).endsWith(invoicesRepository.actionRoutes.getRoute) ? [] :
            ++loads === 1 ? [{ ...fresh }] : [fresh, { id: 78, number: "FV78" }]);
    show(<ContractOurDetails />);
    fireEvent.click(await screen.findByText("FV77"));
    fireEvent.click(screen.getByText("Dodaj FV"));
    await screen.findByText("FV78");
    expect(screen.getByText("Znaleziono: 2 pozycji")).toBeInTheDocument();
    expect(screen.getByText("FV77").closest(".row")).toHaveClass("bg-primary");
    expect(invoicesRepository.currentItems[0]).toBe(fresh);
});

vi.mock("../../../Erp/InvoicesList/InvoiceDetails/KsefSection", () => ({ default: () => null }));
vi.mock("../../../Erp/InvoicesList/InvoiceDetails/InvoicePaymentsSection", () => ({ default: () => null }));
vi.mock("../../../Erp/InvoicesList/Modals/CorrectionModal", () => ({ default: () => null }));

it("szczegóły faktury odrzucają spóźnione pozycje poprzedniej faktury", async () => {
    let finish!: () => void;
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (url, options) => {
        const { id, invoiceId } = JSON.parse(String(options.body)).orConditions[0];
        if (invoiceId === "1") return new Promise(resolve => { finish = () => resolve([{ id: 10, description: "Stara" }]); });
        if (invoiceId) return [{ id: 20, description: "Bieżąca" }];
        return [{ id, number: "Nr " + id, _contract: {}, _entity: {}, _owner: {} }];
    });
    render(<MemoryRouter initialEntries={["/invoice/1"]}>
        <Link to="/invoice/2">Druga</Link>
        <Routes><Route path="/invoice/:id" element={<InvoiceDetails />} /></Routes>
    </MemoryRouter>);
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(screen.getByText("Druga"));
    await screen.findByText("Bieżąca");
    await act(async () => finish());
    expect(screen.getByText("Bieżąca")).toBeInTheDocument();
    expect(screen.getByText("Nr 2")).toBeInTheDocument();
    expect(invoiceItemsRepository.items[0].id).toBe(20);
});

it.each([
    { name: "ContractsList", element: <ContractsList />, repo: dashboard },
    { name: "SecuritiesList", element: <SecuritiesList />, repo: securitiesRepository },
    { name: "Meetings", element: <Meetings />, repo: meetingsRepository },
    { name: "MeetingNotes", element: <MeetingNotes />, repo: meetingNotesRepository },
    { name: "ContractOurDetails", element: <ContractOurDetails />, repo: invoicesRepository },
])("$name po odmontowaniu nie publikuje spóźnionych danych", async ({ element, repo }) => {
    let finish!: () => void;
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async url =>
        String(url).endsWith(repo.actionRoutes.getRoute)
            ? new Promise(resolve => { finish = () => resolve([contract(11)]); }) : []);
    const view = show(element);
    await waitFor(() => expect(finish).toBeDefined());
    view.unmount();
    const publish = vi.spyOn(repo, "publishItems");
    await act(async () => finish());
    expect(publish).not.toHaveBeenCalled();
});

it("zmiana adresu kontraktu odłącza poprzednie faktury", async () => {
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (url, options) => {
        const { id, contractId } = JSON.parse(String(options.body)).orConditions[0];
        if (url.endsWith("/contracts")) return [{ ...contract(Number(id)), _lastUpdated: "2026-01-01" }];
        if (url.endsWith("/invoices")) return [{ id: 77, number: "FV-" + contractId }];
        return [];
    });
    render(<MemoryRouter initialEntries={["/contract/7"]}>
        <Link to="/contract/8">Kolejny</Link>
        <Routes><Route path="/contract/:id" element={<ContractMainViewTabs />} /></Routes>
    </MemoryRouter>);
    fireEvent.click(await screen.findByText("FV-7"));
    fireEvent.click(screen.getByText("Kolejny"));
    expect(screen.queryByText("FV-7")).toBeNull();
    await screen.findByText("FV-8");
    expect(invoicesRepository.currentItems).toEqual([]);
});

it("StrictMode nie dubluje początkowego odczytu zabezpieczeń", async () => {
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue([{ id: 7, _contract: { ourId: "ZN7" } }]);
    show(<React.StrictMode><SecuritiesList /></React.StrictMode>);
    await screen.findByText("ZN7");
    expect(transport).toHaveBeenCalledTimes(1);
});
