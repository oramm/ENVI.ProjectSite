import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { MailboxesPage } from "./MailboxesPage";

afterEach(() => vi.unstubAllGlobals());
const box = (id: number, address: string, extra = {}) => ({ id, address, projectOurId: "P." + id, autoSync: true, lastAttemptAt: null, lastSuccessAt: null, ...extra });
const addresses = () => screen.getAllByRole("checkbox").map(item => item.getAttribute("aria-label")!.split(" ").pop());

it("błędy są na górze, a filtry i szukanie zawężają listę", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ mailboxes: [box(1, "a@x.pl"), box(2, "b@x.pl", { autoSync: false }), box(3, "c@x.pl", { error: "Logowanie odrzucone" })] })));
    render(<MemoryRouter><MailboxesPage title="Skrzynki poczty" /></MemoryRouter>);
    expect(await screen.findByText("Błąd: Logowanie odrzucone")).toBeVisible();
    expect(addresses()).toEqual(["c@x.pl", "a@x.pl", "b@x.pl"]);
    fireEvent.click(screen.getByText("Z błędem (1)"));
    expect(addresses()).toEqual(["c@x.pl"]);
    fireEvent.click(screen.getByText("Wyłączone (1)"));
    expect(addresses()).toEqual(["b@x.pl"]);
    fireEvent.click(screen.getByText("Wszystkie (3)"));
    fireEvent.change(screen.getByLabelText("Szukaj skrzynki"), { target: { value: "p.1" } });
    expect(addresses()).toEqual(["a@x.pl"]);
});

it("włącza pobieranie skrzynki, a odmowę serwera pokazuje przy niej", async () => {
    let autoSync = false;
    let refuse = true;
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
        if (!url.endsWith("/mailboxes/4/autoSync")) return Response.json({ mailboxes: [box(4, "nysa@x.pl", { autoSync })] });
        if (refuse) return Response.json({ errorMessage: "Skrzynka nie ma hasła od PS." }, { status: 409 });
        autoSync = JSON.parse(String(init?.body)).autoSync;
        return Response.json({});
    });
    vi.stubGlobal("fetch", fetch);
    render(<MemoryRouter><MailboxesPage title="Skrzynki poczty" /></MemoryRouter>);
    const toggle = () => screen.getByLabelText("Pobieraj automatycznie nysa@x.pl");
    await waitFor(() => expect(toggle()).not.toBeChecked());
    fireEvent.click(toggle());
    expect(await screen.findByText("Skrzynka nie ma hasła od PS.")).toBeVisible();
    refuse = false;
    fireEvent.click(toggle());
    await waitFor(() => expect(toggle()).toBeChecked());
});
