import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import MainSetup from "../React/MainSetupReact";
import RepositoryReact from "../React/RepositoryReact";
import { ContactSuggestions } from "./ContactSuggestions";

const items = [
    { address: "anna.zieba@gmina.pl", name: "Anna", surname: "Zięba", entity: { id: 7, name: "Gmina" }, similar: [] },
    { address: "stecula@op.pl", name: "", surname: "", entity: null, similar: [{ id: 1, name: "Artur", surname: "Stecuła", entity: "Firma" }] },
];
const request = vi.spyOn(RepositoryReact, "request");
const staff = vi.spyOn(MainSetup, "isRoleAllowed");
beforeEach(() => {
    vi.clearAllMocks();
    staff.mockReturnValue(true);
    request.mockImplementation(async (route: string) => route.endsWith("/contacts") ? { noCompanyId: 54, items } : route === "entities" ? [{ id: 9, name: "Nowa firma" }] : {} as any);
});
const open = async () => { render(<ContactSuggestions messageId={5} />); fireEvent.click(await screen.findByRole("button", { name: /Spoza kontaktów: 2 osoby/ })); };

it("dodaje osobę z tym, co PS już wie", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj anna.zieba@gmina.pl do kontaktów" }));
    expect(screen.getByLabelText("Imię")).toHaveValue("Anna");
    fireEvent.change(screen.getByLabelText("Stanowisko"), { target: { value: " Kierownik " } });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj do kontaktów" }));
    expect(await screen.findByText("Dodano do kontaktów: Anna Zięba")).toBeVisible();
    expect(request).toHaveBeenCalledWith("person", "POST", { name: "Anna", surname: "Zięba", position: "Kierownik", cellphone: "", email: "anna.zieba@gmina.pl", _entity: { id: 7 } });
    expect(screen.getByRole("button", { name: /Spoza kontaktów: 1 osoba/ })).toBeVisible();
});
it("dopisuje adres osobie, która już jest w kontaktach", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /Dopisz stecula@op.pl do: Artur Stecuła/ }));
    expect(await screen.findByText(/Dopisano adres: Artur Stecuła/)).toBeVisible();
    expect(request).toHaveBeenCalledWith("correspondenceContacts", "PUT", { address: "stecula@op.pl", personId: 1 });
});
it("pomija i cofa pominięcie", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Pomiń stecula@op.pl" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cofnij pominięcie stecula@op.pl" }));
    expect(await screen.findByRole("button", { name: "Pomiń stecula@op.pl" })).toBeVisible();
    expect(request).toHaveBeenLastCalledWith("correspondenceContacts", "PUT", { address: "stecula@op.pl", undo: true });
});
it("bez firmy zapisuje osobę bez firmy; firmę można wybrać z listy", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj stecula@op.pl do kontaktów" }));
    fireEvent.change(screen.getByLabelText("Imię"), { target: { value: "Jan" } });
    fireEvent.change(screen.getByLabelText("Nazwisko"), { target: { value: "Nowy" } });
    fireEvent.click(screen.getByRole("button", { name: "Wybierz" }));
    fireEvent.change(await screen.findByLabelText("Wybierz firmę…"), { target: { value: "Nowa" } });
    fireEvent.click(await screen.findByRole("option", { name: /Nowa firma/ }));
    fireEvent.click(screen.getByRole("button", { name: "Dodaj do kontaktów" }));
    await waitFor(() => expect(request).toHaveBeenCalledWith("person", "POST", expect.objectContaining({ email: "stecula@op.pl", _entity: { id: 9 } })));
});
it("odmowa zapisu zostawia formularz z powodem", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj anna.zieba@gmina.pl do kontaktów" }));
    request.mockRejectedValueOnce(Error("Brak uprawnień"));
    fireEvent.click(screen.getByRole("button", { name: "Dodaj do kontaktów" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Brak uprawnień");
    expect(screen.getByLabelText("Imię")).toHaveValue("Anna");
});
it("osoba spoza personelu i błąd serwera: nic nie widać", async () => {
    staff.mockReturnValue(false);
    const { container, unmount } = render(<ContactSuggestions messageId={5} />);
    expect(request).not.toHaveBeenCalled();
    unmount();
    staff.mockReturnValue(true);
    request.mockRejectedValueOnce(Error("500"));
    render(<ContactSuggestions messageId={5} />);
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
});
