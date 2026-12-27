import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FeedScreen } from "../../Correspondence/FeedScreen";

const contract = { id: 51, _ourIdOrNumber_Name: "UM-51 Oczyszczalnia", _project: { ourId: "PR.1" } };
const project = { id: 7, ourId: "PR.1", alias: "Projekt" };
const letterCase = { id: 9, name: "Odbiory", _typeFolderNumber_TypeName_Number_Name: "01 Odbiory" };
const fetch = vi.fn(async (url: string, _init?: RequestInit) => Response.json(url.endsWith("/correspondenceFeed") ? { rows: [], total: 0, nextCursor: null } : []));
const queries = () => fetch.mock.calls.filter(([url]) => url.endsWith("/correspondenceFeed")).map(([, init]) => JSON.parse(String(init!.body)));
const lastQuery = () => queries()[queries().length - 1];
const screenBody = <MemoryRouter><FeedScreen /></MemoryRouter>;

function open(criteria: object) {
    sessionStorage.setItem("filtersableTableSnapshot_contractsLetters", JSON.stringify({ criteria, storedObjects: [] }));
    return render(<React.StrictMode>{screenBody}</React.StrictMode>);
}

beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem("Current User", JSON.stringify({ userName: "test", systemRoleName: "ADMIN" }));
    fetch.mockClear();
    vi.stubGlobal("fetch", fetch);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("zwinięte filtry pokazują wybór przywrócony po powrocie, a lista szuka z tym samym wyborem", async () => {
    open({ creationDateFrom: "2026-09-23", creationDateTo: "2026-12-27", statuses: ["Wysłany"],
        _project: project, _contract: contract, _case: letterCase });
    expect(screen.getByText("Filtry (4)")).toHaveAttribute("aria-expanded", "false");
    for (const label of ["Utworzono: od 23.09.2026 do 27.12.2026", "Status: Wysłany",
        "Kontrakt: UM-51 Oczyszczalnia", "Sprawa: 01 Odbiory"])
        expect(await screen.findByRole("button", { name: "Usuń filtr " + label })).toBeVisible();
    expect(screen.getByText("Filtry (4)")).toBeVisible();
    expect(screen.queryByText(/Filtry zmienione/)).toBeNull();
    await act(async () => { fireEvent.click(screen.getByText("Szukaj")); });
    expect(lastQuery()).toMatchObject({ projectOurId: "PR.1", contractId: 51, caseId: 9, statuses: ["Wysłany"], dateFrom: "2026-09-23" });
});

it("krzyżyk usuwa filtr i od razu szuka; kontrakt zabiera ze sobą sprawę", async () => {
    open({ creationDateFrom: "2026-09-23", creationDateTo: "", _contract: contract, _case: letterCase });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Usuń filtr Kontrakt/ })); });
    await waitFor(() => expect(lastQuery()).toEqual({ filter: "ALL", dateFrom: "2026-09-23", mine: true }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Usuń filtr Utworzono/ })); });
    await waitFor(() => expect(lastQuery()).toEqual({ filter: "ALL", mine: true }));
    expect(screen.queryByRole("button", { name: /Usuń filtr/ })).toBeNull();
    expect(screen.getByText("Filtry")).toBeVisible();
});

it("zmiana bez kliknięcia Szukaj jest nazwana, a domyślny zakres dat widać od wejścia", async () => {
    render(screenBody);
    expect(await screen.findByRole("button", { name: /Usuń filtr Utworzono: od/ })).toBeVisible();
    expect(screen.queryByText(/Filtry zmienione/)).toBeNull();
    await act(async () => { fireEvent.click(screen.getByText("Szukaj")); });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Jarocin" } });
    expect(await screen.findByText(/Filtry zmienione/)).toBeVisible();
    await act(async () => { fireEvent.click(screen.getByText("Szukaj")); });
    expect(screen.queryByText(/Filtry zmienione/)).toBeNull();
});

it("zmiana projektu usuwa kontrakt z innego projektu", async () => {
    open({ _project: { id: 8, ourId: "PR.2" }, _contract: contract, _case: letterCase });
    expect(await screen.findByRole("combobox", { name: "Projekt" })).toHaveValue("PR.2");
    await waitFor(() => expect(screen.queryByRole("button", { name: /Usuń filtr (Kontrakt|Sprawa)/ })).toBeNull());
});
