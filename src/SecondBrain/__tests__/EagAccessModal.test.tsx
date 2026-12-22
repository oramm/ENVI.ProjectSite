import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EagAccessModal from "../EagAccessModal";
import MainSetup from "../../React/MainSetupReact";

const original = MainSetup.serverUrl;
const fetchMock = vi.fn();
const api = "http://localhost:3000/sbAccess/eag";
const row = {personId: 11, label: "Jan Testowy", allowed: false, defaultAllowed: false, mode: "inherit", revision: 3};
const reply = (data: unknown, status = 200) => ({ok: status === 200, status, json: async () => data});
const button = (name: string) => screen.getByRole("button", {name});
beforeEach(() => {
    MainSetup.serverUrl = "http://localhost:3000/";
    vi.stubGlobal("fetch", fetchMock.mockReset());
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); MainSetup.serverUrl = original; });

async function open(person = row) {
    fetchMock.mockResolvedValueOnce(reply([person, {...row, personId: 13, label: "Anna Próba"}]));
    render(<EagAccessModal onHide={vi.fn()} />);
    fireEvent.change(await screen.findByRole("searchbox"), {target: {value: "testowy"}});
    expect(screen.queryByText("Anna Próba")).toBeNull();
    fireEvent.click(screen.getByText(row.label));
}

describe("Centralny dostęp EAG", () => {
    it.each([
        ["inherit", "grant", "Nadaj dostęp indywidualnie", true],
        ["grant", "deny", "Odbierz dostęp indywidualnie", false],
        ["deny", "inherit", "Domyślnie według roli w PS · Bez dostępu", false],
    ] as const)("zmienia %s na %s i weryfikuje zapis bez operacji SB", async (before, mode, choice, allowed) => {
        await open({...row, mode: before, allowed: before === "grant"});
        const save = button("Zapisz dostęp do EAG");
        fireEvent.click(screen.getByLabelText(choice));
        const reason = screen.getByLabelText(/Uzasadnienie zmiany/);
        fireEvent.change(reason, {target: {value: " aa "}});
        expect(save).toBeDisabled();
        fireEvent.change(reason, {target: {value: "  Zakres współpracy  "}});
        fetchMock.mockResolvedValueOnce(reply({})).mockResolvedValueOnce(reply([{...row, mode, allowed, revision: 4}]));
        fireEvent.click(save);
        expect(await screen.findByText(/Potwierdzono ustawienie/)).toHaveTextContent(allowed ? "Ma dostęp" : "Bez dostępu");
        expect(fetchMock.mock.calls).toEqual([
            [api, {credentials: "include"}],
            [api + "/11", {credentials: "include", method: "PUT", headers: {"Content-Type": "application/json"},
                body: JSON.stringify({mode, revision: 3, reason: "Zakres współpracy"})}],
            [api, {credentials: "include"}],
        ]);
    });

    it("konflikt odświeża stan i nie ponawia zapisu", async () => {
        await open();
        fireEvent.click(screen.getByLabelText("Nadaj dostęp indywidualnie"));
        fireEvent.change(screen.getByLabelText(/Uzasadnienie/), {target: {value: "Umowa"}});
        fetchMock.mockResolvedValueOnce(reply({}, 409)).mockResolvedValueOnce(reply([{...row, revision: 4, mode: "deny"}]));
        fireEvent.click(button("Zapisz dostęp do EAG"));
        expect(await screen.findByRole("alert")).toHaveTextContent(/w międzyczasie/);
        expect(screen.getByLabelText("Odbierz dostęp indywidualnie")).toBeChecked();
        expect(button("Zapisz dostęp do EAG")).toBeDisabled();
        expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it("po odmowie serwera usuwa listę i nie proponuje ponowienia", async () => {
        await open();
        fireEvent.click(screen.getByLabelText("Nadaj dostęp indywidualnie"));
        fireEvent.change(screen.getByLabelText(/Uzasadnienie/), {target: {value: "Umowa"}});
        fetchMock.mockResolvedValueOnce(reply({errorMessage: "Brak uprawnienia."}, 403));
        fireEvent.click(button("Zapisz dostęp do EAG"));
        expect(await screen.findByRole("alert")).toHaveTextContent("Brak uprawnienia.");
        expect(screen.queryByText(row.label)).toBeNull();
        expect(screen.queryByText("Odśwież listę")).toBeNull();
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});
