import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RepositoryReact from "../React/RepositoryReact";
import { DispatchEditor } from "./DispatchEditor";
import { Dispatch, dispatchApi, dispatchError, DispatchFiles, Pin } from "./dispatchApi";

const file: Pin = { kind: "DRIVE", gdFileId: "pdf", version: "3", name: "Pismo.pdf", size: 54000,
    mimeType: "application/pdf", md5Checksum: "abc", modifiedTime: "2026-01-15T12:00:00Z" };
const draft: Dispatch = {
    letter: { number: "99093", description: "Pismo testowe ETAP2" }, repliesToLetter: null,
    id: 8, version: 4, attempt: 0, state: "DRAFT", kind: "LETTER", clarifyReason: null, mailboxId: 7,
    letterId: 6, repliesToLetterId: null, sourceMailId: null, fromAddress: "test@example.org", fromName: "Projekt",
    to: [{ name: "", address: "a@example.org" }], cc: [], subject: "Pismo", bodyText: "Tekst", footer: "Stopka",
    attachments: [file], warnings: [], estimatedSize: 72000, pdfOlderToken: null, pdfOlderAck: null, needsReplyChoice: false,
    sentAt: null, lastError: null, acceptedRecipients: [], rejectedRecipients: [], copyState: "NONE", copyAttempts: 0, copyError: null,
};
const catalog: DispatchFiles = { version: 4, files: [{ ...file, key: "DRIVE:pdf" }], repliesTo: [], singleReplyWarning: false, hint: "" };
const http = vi.fn();
const response = (data: object, status = 200) => ({ status, ok: status < 400, json: async () => data });
const answer = (data: object, status?: number) => http.mockResolvedValueOnce(response(data, status));
const payload = (index: number) => JSON.parse(http.mock.calls[index][1].body);
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const button = (name: string) => screen.getByRole("button", { name });
const change = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const click = (name: string) => act(async () => { fireEvent.click(button(name)); });

/** Ekran podaje edytorowi numer z adresu i zamknięcie panelu. */
const onClose = vi.fn();
function Editor() { return <DispatchEditor id={Number(useParams().id)} onClose={onClose} />; }

async function open(data = draft, files = catalog) {
    answer(data);
    if (data.state === "DRAFT") answer(files);
    await act(async () => {
        render(<MemoryRouter initialEntries={["/correspondence/dispatch/8"]}>
            <Routes><Route path="/correspondence/dispatch/:id" element={<Editor />} /></Routes>
        </MemoryRouter>);
    });
}

describe("DispatchEditor", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal("fetch", http.mockReset());
    });
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

    it("odłącza plik z urządzenia i zachowuje plik z Dysku", async () => {
        await open({ ...draft, attachments: [file, { kind: "UPLOAD", uploadId: "test", filename: "foto.jpg", contentType: "image/jpeg", size: 12 }] });
        expect(screen.getByText("foto.jpg")).toBeTruthy();
        expect(screen.getByText("Z urządzenia · 0,012 KB")).toBeInTheDocument();
        answer({ ...draft, version: 5 });
        fireEvent.click(screen.getAllByRole("button", { name: "Odłącz" })[1]);
        await tick(1200);
        expect(payload(2).selection).toEqual([{ key: "DRIVE:pdf" }]);
    });

    it.each(["SENT", "SENDING", "TO_CLARIFY"] as const)("link %s nie montuje formularza szkicu", async state => {
        await open({ ...draft, state, resolutionNote: "Decyzja", repliesToLetter: { number: "R-123" } });
        expect(screen.getByText("Odpowiedź na pismo R-123")).toBeVisible();
        expect(screen.getByText("Decyzja")).toBeVisible();
        expect(screen.queryByLabelText("Temat")).toBeNull();
        expect(screen.queryByText("Wyślij")).toBeNull();
        expect(http).toHaveBeenCalledTimes(1);
    });

    it("409 odświeża stan i zachowuje niezapisany tekst poza edytorem", async () => {
        await open();
        answer({ errorMessage: "Konflikt" }, 409);
        answer({ ...draft, state: "SENT" });
        change("Temat", "Do odzyskania");
        await tick(1100);
        expect(screen.getByText("Do odzyskania")).toBeInTheDocument();
        expect(screen.getByText("Wysyłka: wysłana")).toBeVisible();
        expect(screen.queryByLabelText("Temat")).toBeNull();
    });

    it("zapis czeka, aż adres będzie dokończony, a gotowy adres staje się pigułką", async () => {
        await open();
        const loaded = http.mock.calls.length;
        change("Do", "kow");
        await tick(5000);
        expect(http).toHaveBeenCalledTimes(loaded);
        const to = [...draft.to, { name: "", address: "kowal@example.org" }];
        answer({ ...draft, version: 5, to });
        answer({ ...catalog, version: 5 });
        change("Do", "kowal@example.org, ");
        await tick(1100);
        expect(payload(loaded)).toMatchObject({ to: "a@example.org, kowal@example.org" });
        expect(screen.getByLabelText("Do")).toHaveValue("");
        expect(screen.getByRole("button", { name: "Usuń kowal@example.org" })).toBeVisible();
        change("Do", "now");
        await tick(3000);
        const before = http.mock.calls.filter(([, init]) => init?.method === "PUT").length;
        fireEvent.blur(screen.getByLabelText("Do"));
        await tick(1100);
        expect(http.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(before + 1);
    });

    it("409 z PARTIAL zachowuje bufor po odświeżeniu i pozwala wrócić bez PUT", async () => {
        await open();
        const current = { ...draft, state: "TO_CLARIFY", clarifyReason: "PARTIAL", copyState: "OK", version: 8, attempt: 1,
            attempts: [{ attempt: 1, outcome: "PARTIAL", acceptedRecipients: ["a@example.org"], rejectedRecipients: ["b@example.org"] }] };
        answer({}, 409);
        answer(current);
        change("Temat", "Odzyskaj");
        await tick(1100);
        answer(current);
        await click("Odśwież widok");
        await click("Wróć do szkicu");
        fireEvent.click(screen.getByLabelText(/dwa razy/));
        fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
        await tick(500);
        await click("Wróć do szkicu");
        expect(screen.getByLabelText(/dwa razy/)).not.toBeChecked();
        fireEvent.click(screen.getByLabelText(/dwa razy/));
        answer({ ...draft, version: 9 });
        answer(catalog);
        await click("Potwierdzam powrót do szkicu");
        await tick(2000);
        expect(payload(5)).toEqual({ version: 8, action: "BACK_TO_DRAFT", confirmPossibleDuplicate: true });
        expect(http.mock.calls.filter(([, init]) => init.method === "PUT")).toHaveLength(1);
        expect(screen.getByText("Odzyskaj")).toBeInTheDocument();
        expect(screen.getByLabelText("Temat")).toHaveValue("Pismo");
    });

    it.each(["Odpowiedz", "Odpowiedz wszystkim"])("SENT bez aktywnej kopii — %s pozostawia szczegóły i prosi o odświeżenie", async action => {
        answer({ ...draft, state: "SENT", incomingMailId: 31 });
        answer({ mailboxes: [{ id: 7, canDispatch: true }] });
        await act(async () => { render(<MemoryRouter initialEntries={["/correspondence/dispatch/8"]}>
            <Routes><Route path="/correspondence/dispatch/:id" element={<Editor />} /></Routes>
        </MemoryRouter>); });
        answer({ errorMessage: "Wiadomość zmieniła się. Odśwież widok." }, 409);
        const origin = window.location.hash;
        await click(action);
        expect(payload(2)).toEqual({ kind: action === "Odpowiedz" ? "REPLY" : "REPLY_ALL",
            mailboxId: 7, sourceMailId: 31 });
        expect(screen.getByText(/Odśwież widok/)).toBeVisible();
        expect(window.location.hash).toBe(origin);
    });

    it("odpowiedź na własną kopię otwiera szkic z adresatem w polu Do", async () => {
        const reply = { ...draft, id: 9, kind: "REPLY", sourceMailId: 31, letterId: null, to: [{ name: "", address: "anna@example.org" }] };
        answer({ ...draft, state: "SENT", incomingMailId: 31 });
        answer({ mailboxes: [{ id: 7, canDispatch: true }] });
        await act(async () => { render(<MemoryRouter initialEntries={["/correspondence/dispatch/8"]}>
            <Routes><Route path="/correspondence/dispatch/:id" element={<Editor />} /></Routes>
        </MemoryRouter>); });
        answer(reply);
        await click("Odpowiedz");
        expect(payload(2)).toEqual({ kind: "REPLY", mailboxId: 7, sourceMailId: 31 });
        expect(window.location.hash).toBe("#/correspondence/dispatch/9");
        answer(reply);
        answer(catalog);
        await act(async () => { render(<MemoryRouter initialEntries={[window.location.hash.slice(1)]}>
            <Routes><Route path="/correspondence/dispatch/:id" element={<Editor />} /></Routes>
        </MemoryRouter>); });
        expect(screen.getByRole("button", { name: "Usuń anna@example.org" })).toBeVisible();
        window.location.hash = "";
    });

    it.each(["UNKNOWN", "PARTIAL"] as const)("SENT po decyzji %s rozdziela czas próby i decyzji", async outcome => {
        await open({ ...draft, state: "SENT", attempt: 2, sentAt: "2026-12-19T13:05Z",
            attempts: [{ attempt: 2, outcome, resolution: "CONFIRM_SENT", resolvedByName: "Jan Test",
                claimedAt: "2026-12-19T09:21Z", finishedAt: "2026-12-19T09:22Z", resolvedAt: "2026-12-19T15:11Z",
                acceptedRecipients: ["a@example.org"], rejectedRecipients: [], smtpResponse: "550 no", resolutionNote: "Telefon" }] });
        expect(screen.getByRole("status")).toHaveTextContent(outcome === "PARTIAL" ? "10:22" : "14:05");
        expect(screen.getByText(/Jan Test.*16:11/)).toBeVisible();
        expect(screen.getByText("550 no")).not.toBeVisible();
        if (outcome === "UNKNOWN") {
            expect(screen.getByText(/Brak dowodu/)).toBeVisible();
            expect(screen.queryByText(/Przyjęte adresy/)).toBeNull();
        }
    });

    it("pokazuje komunikat skrzynki i ukrywa inne błędy infrastruktury", () => {
        const message = "Nie udało się połączyć ze skrzynką test@example.org. Spróbuj za chwilę.";
        const error = (text: string) => Object.assign(new Error(text), { status: 503 });
        expect(dispatchError(error(message))).toBe(message);
        expect(dispatchError(error("SQL"))).not.toContain("SQL");
    });

    it("blokuje wysyłkę do końca obu zapisów, następnie wysyła nową wersję i odpytuje po przyjęciu", async () => {
        await open();
        let finish!: (data: object) => void;
        http.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
        change("Temat", "Nowy temat");
        await tick(999);
        expect(http).toHaveBeenCalledTimes(2);
        expect(button("Wyślij")).toBeDisabled();
        await tick(1);
        expect(http.mock.calls[2][1]).toMatchObject({ method: "PUT", credentials: "include" });
        expect(payload(2)).toEqual({ version: 4, subject: "Nowy temat" });
        change("Treść wiadomości", "Dopisek");
        await click("Wyślij");
        expect(http).toHaveBeenCalledTimes(3);
        const first = { ...draft, subject: "Nowy temat", version: 5 };
        await act(async () => { finish(response(first)); });
        expect(screen.getByLabelText("Treść wiadomości")).toHaveValue("Dopisek");
        expect(button("Wyślij")).toBeDisabled();
        answer({ ...first, bodyText: "Dopisek", version: 6 });
        await tick(1000);
        expect(payload(3)).toEqual({ version: 5, bodyText: "Dopisek" });
        expect(screen.getByText(/Zapisano/)).toBeInTheDocument();
        expect(button("Wyślij")).toBeEnabled();
        answer({ version: 7, state: "SENDING", attempt: 1 }, 202);
        await click("Wyślij");
        expect(http.mock.calls[4][0]).toMatch(/mailDispatches\/8\/send$/);
        expect(payload(4)).toEqual({ version: 6 });
        expect(screen.getByText("Wysyłka: wysyła się")).toBeInTheDocument();
        await tick(1999);
        expect(http).toHaveBeenCalledTimes(5);
        answer({ ...first, state: "SENDING", version: 7 });
        await tick(1);
        expect(http.mock.calls[5][1].method).toBe("GET");
        answer({ ...first, state: "SENT", copyState: "OK" });
        await tick(2000);
        expect(screen.getByText("Wysyłka: wysłana")).toBeInTheDocument();
        await tick(4000);
        expect(http).toHaveBeenCalledTimes(7);
    });

    it("brak podpisu nie blokuje, ale wymaga potwierdzenia, a serwer dostaje dokładnie ten powód", async () => {
        await open({ ...draft, unsigned: "NO_SIGNATURE" });
        expect(screen.getByText(/Brak podpisu w PS/)).toBeVisible();
        expect(button("Wyślij")).toBeDisabled();
        fireEvent.click(screen.getByLabelText(/Wysyłam bez podpisu/));
        expect(button("Wyślij")).toBeEnabled();
        answer({ version: 5, state: "SENDING", attempt: 1 }, 202);
        await click("Wyślij");
        expect(payload(2)).toEqual({ version: 4, unsignedConfirmed: "NO_SIGNATURE" });
    });

    it("podpis złożony poza szkicem widać po powrocie do PS, a stara zgoda nie przechodzi na inny powód", async () => {
        await open({ ...draft, unsigned: "NO_SIGNATURE" });
        fireEvent.click(screen.getByLabelText(/Wysyłam bez podpisu/));
        answer({ ...draft, unsigned: "NOT_ATTACHED" });
        answer(catalog);
        await act(async () => { fireEvent.blur(window); fireEvent.focus(window); });
        expect(screen.getByLabelText(/bez podpisanego PDF-a/)).not.toBeChecked();
        expect(button("Wyślij")).toBeDisabled();
        answer({ ...draft, unsigned: null });
        answer(catalog);
        await act(async () => { fireEvent.blur(window); fireEvent.focus(window); });
        expect(screen.queryByText(/podpisany PDF nie jest dołączony/)).toBeNull();
        expect(button("Wyślij")).toBeEnabled();
    });

    it("powrót do PS po nieudanym zapisie nie cofa wpisanego tekstu", async () => {
        await open({ ...draft, unsigned: "NO_SIGNATURE" });
        fireEvent.click(screen.getByLabelText(/Wysyłam bez podpisu/));
        answer({}, 503);
        change("Temat", "Mój nowy temat");
        await tick(1100);
        const calls = http.mock.calls.length;
        await act(async () => { fireEvent.blur(window); fireEvent.focus(window); });
        expect(http).toHaveBeenCalledTimes(calls);
        expect(screen.getByLabelText("Temat")).toHaveValue("Mój nowy temat");
        expect(button("Wyślij")).toBeDisabled();
    });

    it("autozapis po podpisie: podpisany PDF jest wymianą, a nie utraconym plikiem", async () => {
        await open({ ...draft, unsigned: "NO_SIGNATURE" });
        const signed = { ...file, gdFileId: "podpisany", name: "Pismo podpisane.pdf" };
        answer({ ...draft, version: 5, subject: "Inny", attachments: [signed], unsigned: null });
        answer({ ...catalog, version: 5, files: [{ ...signed, key: "DRIVE:podpisany" }] });
        change("Temat", "Inny");
        await tick(1100);
        expect(screen.queryByText(/Odłączono/)).toBeNull();
        expect(screen.queryByText(/Brak pliku w tym folderze/)).toBeNull();
        expect(button("Wyślij")).toBeEnabled();
    });

    it("po konflikcie zachowuje tekst do skopiowania i nie ponawia zapisu", async () => {
        await open();
        answer({ errorMessage: "Stan lub wersja zlecenia uległy zmianie. Odśwież widok." }, 409);
        answer({ ...draft, version: 5 });
        change("Temat", "Mój tekst");
        await tick(4000);
        expect(screen.getByText(/wersja zlecenia/)).toBeInTheDocument();
        expect(screen.getByLabelText("Temat")).toHaveValue(draft.subject);
        expect(screen.getByText("Mój tekst")).toBeInTheDocument();
        expect(button("Wyślij")).toBeDisabled();
        expect(http).toHaveBeenCalledTimes(4);
    });

    it("wymaga podstawy i rzeczywistej daty potwierdzenia", async () => {
        await open({ ...draft, state: "TO_CLARIFY", clarifyReason: "UNKNOWN" });
        const date = "2024-06-10T11:30";
        change("Rzeczywista data i godzina wysyłki", date);
        change("Podstawa potwierdzenia wysyłki", "   ");
        expect(button("Potwierdź wysłanie")).toBeDisabled();
        change("Podstawa potwierdzenia wysyłki", "Telefon od adresata");
        answer({ ...draft, state: "SENT", copyState: "OK" });
        await click("Potwierdź wysłanie");
        expect(http.mock.calls[1][0]).toMatch(/\/resolve$/);
        expect(payload(1)).toEqual({ version: 4, action: "CONFIRM_SENT", basis: "Telefon od adresata", sentAt: new Date(date).toISOString() });
    });

    it("przywraca szkic po zgodzie na ryzyko duplikatu bez wysyłania", async () => {
        await open({ ...draft, state: "TO_CLARIFY", clarifyReason: "UNKNOWN" });
        const label = "Przywróć szkic do ponownej wysyłki";
        await click(label);
        expect(button("Potwierdzam powrót do szkicu")).toBeDisabled();
        fireEvent.click(screen.getByLabelText(/dwa razy/));
        answer({ ...draft, attempt: 2 });
        answer(catalog);
        await click("Potwierdzam powrót do szkicu");
        expect(payload(1)).toEqual({ version: 4, action: "RESEND", confirmPossibleDuplicate: true });
        expect(button("Wyślij")).toBeEnabled();
        expect(http.mock.calls.some(([url]) => url.endsWith("/send"))).toBe(false);
    });

    it("pokazuje ostrzeżenia, zapisuje jedno pismo i zgodę dla właściwej pary wersji", async () => {
        const warning = { ...draft, pdfOlderToken: "para", needsReplyChoice: true, estimatedSize: 56000000,
            warnings: ["Pominięto wewnętrzne adresy ENVI w DW.", "Dokument zmieniono po utworzeniu PDF."] };
        await open(warning, { ...catalog, singleReplyWarning: true, repliesTo: [
            { id: 2, number: "A", description: "Wniosek" }, { id: 3, number: "A", description: "Zmiana" }] });
        expect(screen.getByRole("heading", { name: "Wysyłka pisma 99093" })).toBeInTheDocument();
        expect(screen.getByRole("option", { name: "A - Wniosek" })).toHaveValue("2");
        expect(screen.queryByText(/wpis \d/i)).toBeNull();
        expect(screen.getByText(/Pominięto wewnętrzne/)).toBeInTheDocument();
        expect(screen.getByText(/tylko wybrane/)).toBeInTheDocument();
        expect(screen.getByText(/przekraczać limit/)).toBeInTheDocument();
        expect(button("Wyślij")).toBeDisabled();
        const chosen = { ...warning, repliesToLetterId: 2, needsReplyChoice: false, version: 5 };
        answer(chosen);
        await act(async () => { change("Pismo źródłowe", "2"); });
        expect(payload(2)).toEqual({ version: 4, repliesToLetterId: 2 });
        expect(button("Wyślij")).toBeDisabled();
        answer({ ...chosen, pdfOlderAck: "para", version: 6 });
        await act(async () => { fireEvent.click(screen.getByLabelText(/Chcę wysłać ten PDF/)); });
        expect(payload(3)).toEqual({ version: 5, pdfOlderAck: "para" });
        expect(button("Wyślij")).toBeEnabled();
    });

    it("podgląd podaje wersję szkicu, a dopiero jawne odświeżenie zmienia przypięcie", async () => {
        const newer = { ...file, version: "8" };
        await open(draft, { ...catalog, files: [{ ...newer, key: "DRIVE:pdf" }] });
        expect(button("Wyślij")).toBeDisabled();
        answer({ errorMessage: "Załącznik uległ zmianie." }, 409);
        await click("Podgląd");
        expect(http.mock.calls[2][0]).toMatch(/attachments\/0\/content\?version=4&preview=1$/);
        expect(screen.getByText("Załącznik uległ zmianie.")).toBeInTheDocument();
        answer({ ...draft, version: 5, attachments: [newer] });
        await click("Użyj nowej wersji");
        expect(payload(3)).toEqual({ version: 4, selection: [{ key: "DRIVE:pdf", version: "8", refresh: true }] });
    });

    it("ponawia tylko kopię i sprawdza jej stan", async () => {
        await open({ ...draft, state: "SENT", copyState: "PENDING" });
        answer({ copyState: "PENDING" }, 202);
        await click("Ponów kopię");
        expect(http.mock.calls[1][0]).toMatch(/\/copy$/);
        answer({ ...draft, state: "SENT", copyState: "OK" });
        await tick(2000);
        expect(screen.getByText(/Kopia zapisana/)).toBeInTheDocument();
    });

    it("po błędzie przygotowania przywraca edycję i pokazuje wynik z serwera", async () => {
        await open({ ...draft, state: "SENDING", attempt: 1 });
        answer({ ...draft, attempt: 2, version: 6, lastError: "Wiadomość po złożeniu przekracza limit rozmiaru." });
        answer(catalog);
        await tick(2000);
        expect(screen.getByText(/po złożeniu przekracza/)).toBeInTheDocument();
        expect(screen.getByLabelText("Temat")).not.toHaveAttribute("readonly");
        expect(button("Usuń szkic")).toBeEnabled();
        await tick(4000);
        expect(http).toHaveBeenCalledTimes(3);
    });

    it("po odrzuceniu wraca do szkicu, bez ponowienia wysyłki", async () => {
        await open({ ...draft, state: "TO_CLARIFY", clarifyReason: "REJECTED", attempt: 1 });
        answer({ ...draft, attempt: 2, version: 5 });
        answer({ ...catalog, version: 5 });
        await click("Wróć do szkicu");
        expect(payload(1)).toEqual({ version: 4, action: "BACK_TO_DRAFT" });
        expect(button("Wyślij")).toBeEnabled();
    });

    it.each([["PARTIAL", "OK"], ["UNKNOWN", "FAILED"]] as const)(
        "po częściowym przyjęciu (%s) blokuje powrót do czasu wyniku kopii %s", async (clarifyReason, copyState) => {
            const pending: Dispatch = { ...draft, state: "TO_CLARIFY", clarifyReason, attempt: 1, copyState: "PENDING",
                attempts: [{ attempt: 1, claimedAt: "2024-06-10T11:30Z", finishedAt: null, outcome: "PARTIAL",
                    acceptedRecipients: ["a@example.org"], rejectedRecipients: ["b@example.org"], resolutionNote: null }] };
            await open(pending);
            expect(button("Wróć do szkicu")).toBeDisabled();
            expect(screen.getByText(/Do szkicu.*kopi.*Wysłanych/)).toBeInTheDocument();
            expect(button("Ponów kopię")).toBeEnabled();
            await click("Wróć do szkicu");
            expect(http).toHaveBeenCalledTimes(1);
            answer({ ...pending, copyState, copyError: copyState === "FAILED" ? "Po 5 próbach PS nie potwierdził zapisu kopii." : null });
            await tick(2000);
            expect(button("Wróć do szkicu")).toBeEnabled();
            if (copyState === "FAILED") expect(screen.getByText(/Po 5 próbach/)).toBeInTheDocument();
            expect(screen.queryByText("Ponów kopię")).toBeNull();
            expect(screen.queryByText(/Do szkicu.*kopi.*Wysłanych/)).toBeNull();
        });

    it("po częściowym przyjęciu wymaga podstawy i daty, także przy błędzie kopii", async () => {
        await open({ ...draft, state: "TO_CLARIFY", clarifyReason: "PARTIAL", copyState: "FAILED",
            attempts: [{ attempt: 0, claimedAt: "2024-06-10T11:30Z", finishedAt: null, outcome: "PARTIAL",
                acceptedRecipients: ["a@example.org"], rejectedRecipients: ["b@example.org"], resolutionNote: null }] });
        expect(screen.getByText(/Odrzucone adresy: b@example.org/)).toBeInTheDocument();
        expect(screen.getByText(/Serwer pocztowy przyjął tylko część/)).toBeInTheDocument();
        expect(screen.queryByText("Ponów kopię")).toBeNull();
        expect(button("Wróć do szkicu")).toBeEnabled();
        expect(screen.queryByText("Wyślij")).toBeNull();
        expect(screen.queryByLabelText("Podstawa potwierdzenia wysyłki")).toBeNull();
        await click("Uznaj za wysłane");
        expect(screen.getByText(/Nikomu nie wyśle/)).toBeVisible();
        change("Podstawa potwierdzenia wysyłki", "Telefon");
        expect(button("Potwierdź wysłanie")).toBeDisabled();
        const date = "2024-06-10T11:30";
        change("Rzeczywista data i godzina wysyłki", date);
        answer({ ...draft, state: "SENT" });
        await click("Potwierdź wysłanie");
        expect(payload(1)).toEqual({ version: 4, action: "CONFIRM_SENT", basis: "Telefon", sentAt: new Date(date).toISOString() });
    });

    it("UNKNOWN z dowodem PARTIAL ostrzega i przywraca szkic bez ponowienia", async () => {
        await open({ ...draft, state: "TO_CLARIFY", clarifyReason: "UNKNOWN", attempt: 1,
            attempts: [{ attempt: 1, claimedAt: "2024-06-10T11:30Z", finishedAt: null, outcome: "PARTIAL",
                acceptedRecipients: ["a@example.org"], rejectedRecipients: ["b@example.org"], resolutionNote: null }] });
        expect(screen.getByText(/Serwer pocztowy przyjął tylko część/)).toBeInTheDocument();
        expect(screen.getByText(/Odrzucone adresy: b@example.org/)).toBeInTheDocument();
        expect(screen.queryByText("Przywróć szkic do ponownej wysyłki")).toBeNull();
        expect(button("Uznaj za wysłane")).toBeEnabled();
        answer({ ...draft, attempt: 2 });
        answer(catalog);
        await click("Wróć do szkicu");
        expect(button("Potwierdzam powrót do szkicu")).toBeDisabled();
        expect(http).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByLabelText(/dwa razy/));
        await click("Potwierdzam powrót do szkicu");
        expect(payload(1)).toEqual({ version: 4, action: "BACK_TO_DRAFT", confirmPossibleDuplicate: true });
        expect(button("Wyślij")).toBeEnabled();
        expect(http.mock.calls.some(([url]) => url.endsWith("/send"))).toBe(false);
    });

    it("wybór dodatkowego pliku zachowuje przypięcie pozostałych, a brak odpowiedzi wymaga jawnego wyboru", async () => {
        const next = { ...file, gdFileId: "drugi", version: "9", name: "Drugi.pdf" };
        const files = { ...catalog, files: [...catalog.files, { ...next, key: "DRIVE:drugi" }] };
        await open({ ...draft, needsReplyChoice: true }, files);
        expect(button("Wyślij")).toBeDisabled();
        answer({ ...draft, version: 5 });
        await act(async () => { change("Pismo źródłowe", "none"); });
        expect(payload(2)).toEqual({ version: 4, repliesToLetterId: null });
        answer({ ...draft, version: 6, attachments: [file, next] });
        await click("+ Dodaj z Dysku");
        await click("Dołącz");
        expect(payload(3)).toEqual({ version: 5, selection: [{ key: "DRIVE:pdf" }, { key: "DRIVE:drugi", version: "9" }] });
    });

    it("po 409 i 503 przechowuje obie wersje bez ponowienia zapisu", async () => {
        await open();
        answer({}, 409);
        answer(draft);
        change("Temat", "Pierwsza");
        await tick(1100);
        answer(draft);
        await click("Odśwież widok");
        answer({}, 503);
        change("Temat", "Druga");
        await tick(1100);
        answer(draft);
        await click("Zachowaj tekst i odśwież widok");
        await tick(2000);
        expect(screen.getByText("Pierwsza")).toBeInTheDocument();
        expect(screen.getByText("Druga")).toBeInTheDocument();
        expect(screen.getByLabelText("Temat")).not.toHaveAttribute("readonly");
        expect(http.mock.calls.filter(([, init]) => init.method === "PUT")).toHaveLength(2);
    });
    it("mail roboczy z plikiem pisma do zewnętrznego adresata zachowuje wersję i nie wymaga formalnej wysyłki", async () => {
        const boxes = vi.spyOn(dispatchApi, "boxes").mockResolvedValue([]);
        const working: Dispatch = { ...draft, kind: "NEW", letterId: null, letter: null, regardingLetterId: 6,
            regardingLetter: draft.letter, attachments: [], to: [{ name: "", address: "firma@example.org" }] };
        await open(working, { ...catalog, files: [{ ...file, source: "LETTER", key: "DRIVE:pdf" }] });
        answer({ ...working, version: 5, attachments: [file] });
        await click("+ Dodaj z Dysku");
        await click("Dołącz");
        expect(payload(2)).toEqual({ version: 4, selection: [{ key: "DRIVE:pdf", version: "3" }] });
        answer({ version: 6, state: "SENDING", attempt: 1 }, 202);
        await click("Wyślij");
        expect(payload(3)).toEqual({ version: 5 });
        expect(http.mock.calls[3][0]).toMatch(/\/send$/);
        boxes.mockRestore();
    });

    it("przekazanie maila z pismem pozwala odłączyć podpowiedziane pismo", async () => {
        await open({ ...draft, kind: "FORWARD", sourceMailId: 31, letterId: null, letter: null, regardingLetterId: 6, regardingLetter: draft.letter, attachments: [] });
        answer({ ...draft, version: 5, kind: "FORWARD", sourceMailId: 31, letterId: null, letter: null, regardingLetterId: null, regardingLetter: null, attachments: [] });
        await click("Odłącz pismo");
        expect(payload(2)).toEqual({ version: 4, regardingLetterId: null });
        expect(screen.queryByText("Odłącz pismo")).toBeNull();
    });

    it("po próbie przenosi do kosza tylko po potwierdzeniu i z bieżącą wersją", async () => {
        await open({ ...draft, attempt: 2 });
        const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
        await click("Usuń szkic");
        expect(http).toHaveBeenCalledTimes(2);
        answer({ deleted: true });
        await click("Usuń szkic");
        expect(http.mock.calls[2][0]).toMatch(/mailDispatches\/8\?version=4$/);
        expect(http.mock.calls[2][1].method).toBe("DELETE");
        expect(onClose).toHaveBeenCalledOnce();
        confirm.mockRestore();
    });

    it("409 kosza zachowuje powód i tekst mimo nieudanego odczytu, bez ponowienia", async () => {
        await open();
        answer({ errorMessage: "Szkic przeniesiono do kosza" }, 409);
        answer({}, 404);
        change("Temat", "Moja wersja");
        await tick(3100);
        expect(screen.getByText(/Szkic przeniesiono do kosza/)).toBeVisible();
        expect(screen.getByText("Moja wersja")).toBeInTheDocument();
        expect(http.mock.calls.filter(([, init]) => init.method === "PUT")).toHaveLength(1);
    });

    it("P1.1 odzyskuje wpis podczas odłączania i odblokowuje decyzje PARTIAL", async () => {
        await open();
        let finish!: () => void;
        http.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(response({}, 409)); }));
        await click("Odłącz");
        change("Temat", "Jeszcze piszę");
        answer({ ...draft, state: "TO_CLARIFY", clarifyReason: "PARTIAL", copyState: "OK" });
        await act(async () => finish());
        expect(screen.getByText("Jeszcze piszę")).toBeInTheDocument();
        expect(button("Wróć do szkicu")).toBeEnabled();
        expect(button("Uznaj za wysłane")).toBeEnabled();
    });

    it.each(["DRAFT", "TO_CLARIFY"] as const)("N1 obce 200 %s zachowuje późny tekst bez PUT", async state => {
        await open();
        const current = { ...draft, state, version: 7, clarifyReason: "PARTIAL", copyState: "OK" };
        let finish!: () => void;
        http.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(response(current)); }));
        await click("Odłącz");
        change("Temat", "Jeszcze piszę");
        answer(current);
        await act(async () => finish());
        await tick(1500);
        expect(screen.getByText("Jeszcze piszę")).toBeInTheDocument();
        expect(http.mock.calls.filter(call => call[1].method === "PUT")).toHaveLength(1);
        if (state === "TO_CLARIFY") expect(button("Wróć do szkicu")).toBeEnabled();
    });
    it("N2 N8 niedostępny plik wymaga odłączenia nawet przy zgodnym katalogu", async () => {
        await open({ ...draft, attachments: [{ ...file, unavailable: true } as Pin] });
        expect(button("Wyślij")).toBeDisabled();
        expect(screen.queryByText("Podgląd")).toBeNull();
        expect(screen.queryByText("Pobierz")).toBeNull();
        expect(button("Odłącz")).toBeEnabled();
    });
    it("N9 opóźniony podgląd starej wersji nie podmienia nowych bajtów", async () => {
        await open();
        URL.createObjectURL = vi.fn(() => "blob:fresh");
        URL.revokeObjectURL = vi.fn();
        const pdf = { ok: true, blob: async () => new Blob(["%PDF"], { type: "application/pdf" }) };
        let finish!: () => void;
        http.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(pdf); }));
        await click("Podgląd");
        answer({ ...draft, version: 5, subject: "Inny" });
        http.mockResolvedValueOnce(pdf);
        change("Temat", "Inny");
        await tick(1100);
        expect(http.mock.calls[4][0]).toMatch(/version=5&preview=1$/);
        await act(async () => finish());
        expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    });
    it("N9 autozapis zachowuje otwarty PDF", async () => {
        await open();
        URL.createObjectURL = vi.fn(() => "blob:first");
        URL.revokeObjectURL = vi.fn();
        http.mockResolvedValueOnce({ ok: true, blob: async () => new Blob(["%PDF"], { type: "application/pdf" }) });
        await click("Podgląd");
        const frame = screen.getByTitle("Pismo.pdf");
        answer({ ...draft, version: 5, subject: "Inny" });
        change("Temat", "Inny");
        await tick(1100);
        expect(screen.getByTitle("Pismo.pdf")).toBe(frame);
    });
    it("P2.8 autozapis pokazuje nazwę utraconego przypięcia", async () => {
        await open();
        answer({ ...draft, version: 5, subject: "Inny", attachments: [] });
        change("Temat", "Inny");
        await tick(1100);
        expect(screen.getByText(/Odłączono.*Pismo.pdf/)).toBeVisible();
    });

    it("P1.2 zamyka podgląd po zmianie wersji pod tym samym kluczem", async () => {
        await open();
        URL.createObjectURL = vi.fn(() => "blob:first");
        URL.revokeObjectURL = vi.fn();
        http.mockResolvedValueOnce({ ok: true, blob: async () => new Blob(["%PDF"], { type: "application/pdf" }) });
        await click("Podgląd");
        expect(screen.getByTitle("Pismo.pdf")).toHaveAttribute("src", "blob:first#navpanes=0&view=FitH");
        answer({}, 409);
        answer({ ...draft, version: 5, attachments: [{ ...file, name: "Nowy.pdf", md5Checksum: "x" }] });
        change("Temat", "Inny");
        await tick(1100);
        expect(screen.queryByText(/Podgląd ·/)).toBeNull();
        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:first");
    });

    it("P3.1 przyciski plików mają opis pliku i folderu", async () => {
        await open(draft, { ...catalog, files: [...catalog.files, { ...file, source: "CASE", name: "Akt.pdf",
            gdFileId: "akt", key: "DRIVE:akt" }] });
        await click("+ Dodaj z Dysku");
        expect(button("Dołącz")).toHaveAccessibleDescription(/Akt.pdf.*Sprawa/);
        for (const action of ["Podgląd", "Pobierz", "Odłącz"]) expect(button(action)).toHaveAccessibleDescription(/Pismo.pdf.*Pismo/);
    });

    it("P1.3 i P3.1 decyzje o dwóch plikach z opisami trafiają do jednego PUT", async () => {
        const second = { ...file, name: "Akt.pdf", source: "CASE" as const, gdFileId: "akt" };
        await open({ ...draft, attachments: [file, second] }, { ...catalog, files: [file, second].map(p =>
            ({ ...p, version: "6", key: "DRIVE:" + p.gdFileId })) });
        const update = screen.getAllByRole("button", { name: "Użyj nowej wersji" });
        expect(update[0]).toHaveAccessibleDescription(/Pismo.pdf.*Pismo/);
        fireEvent.click(update[0]);
        expect(http).toHaveBeenCalledTimes(2);
        const remove = screen.getAllByRole("button", { name: "Odłącz" })[1];
        expect(remove).toHaveAccessibleDescription(/Akt.pdf.*Sprawa/);
        answer({ ...draft, version: 5 });
        await act(async () => { fireEvent.click(remove); });
        expect(payload(2)).toEqual({ version: 4, selection: [{ key: "DRIVE:pdf", version: "6", refresh: true }] });
    });

    it("P2.1 chroni kopię do jawnego odrzucenia", async () => {
        await open();
        answer({}, 409);
        answer(draft);
        change("Temat", "Zachowaj");
        await tick(1100);
        const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
        await click("Odrzuć kopie");
        expect(screen.getByText("Zachowaj")).toBeInTheDocument();
        await click("Odrzuć kopie");
        expect(screen.queryByText("Zachowaj")).toBeNull();
        confirm.mockRestore();
    });

    it("P2.2 zachowuje ostrzeżenie podczas odczytu i po błędzie, ponawia oba odczyty", async () => {
        await open(draft, { ...catalog, files: [{ ...file, key: "DRIVE:pdf", version: "8" }] });
        let finish!: () => void;
        http.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(response({}, 503)); }));
        await click("Odśwież listę plików");
        expect(button("Wyślij")).toBeDisabled();
        expect(screen.getByText(/Plik na Dysku/)).toBeVisible();
        await act(async () => finish());
        expect(button("Wyślij")).toBeDisabled();
        answer(draft);
        answer(catalog);
        await click("Wczytaj szkic ponownie");
        expect(button("Wyślij")).toBeEnabled();
        expect(http.mock.calls[4][0]).toMatch(/files$/);
    });

    it("P2.2 po konflikcie odświeża katalog i zachowuje kopię tekstu", async () => {
        await open();
        answer({ errorMessage: "Pismo zmieniło się. Odśwież widok." }, 409);
        answer({ ...draft, version: 5 });
        change("Temat", "Moja kopia");
        await tick(1100);
        answer({ ...draft, version: 6, caseId: null, warnings: ["Usunięto sprawę. Sprawdź załączniki."] });
        answer({ ...catalog, version: 6, files: [] });
        await click("Odśwież widok");
        expect(screen.getByText("Moja kopia")).toBeInTheDocument();
        expect(screen.getByText(/Usunięto sprawę/)).toBeVisible();
        expect(screen.getByText(/Brak pliku w tym folderze/)).toBeVisible();
        expect(button("Wyślij")).toBeDisabled();
    });

    it("P2.5 dziedziczy umowę sprawy bez pokazywania kluczy w trakcie odczytu", async () => {
        const boxes = vi.spyOn(dispatchApi, "boxes").mockResolvedValue([]);
        const options = vi.spyOn(RepositoryReact, "request").mockResolvedValue([]);
        await open({ ...draft, kind: "NEW", letterId: null, letter: null, caseId: 733, effectiveContractId: 81,
            contractNumber: "U-1", contractName: "Budowa", caseNumber: 8, caseName: "Odbiór" });
        fireEvent.click(screen.getByText("Kontrakt, sprawa i pismo"));
        expect(screen.getByText(/Kontrakt: U-1 — Budowa/)).toBeVisible();
        expect(screen.getByText(/Sprawa: 8 — Odbiór/)).toBeVisible();
        expect(screen.queryByText(/733/)).toBeNull();
        expect(options).toHaveBeenCalledWith("cases", "POST", { orConditions: [{ contractId: 81, milestoneParentType: "CONTRACT" }] });
        options.mockRestore();
        boxes.mockRestore();
    });

    it("P2.8 informuje o nazwie pliku utraconego przy zmianie pisma", async () => {
        await open({ ...draft, sourceMailId: 55 });
        answer({ ...draft, letterId: null, letter: null, attachments: [], version: 5 });
        answer({ ...catalog, version: 5 });
        await click("Odłącz pismo i jego pliki");
        expect(screen.getByText(/Odłączono pliki.*Pismo.pdf/)).toBeVisible();
    });

    it("PARTIAL bez historii ostrzega także w oknie zgody", async () => {
        await open({ ...draft, state: "TO_CLARIFY", clarifyReason: "PARTIAL", copyState: "OK", acceptedRecipients: ["a@example.org"] });
        expect(screen.getByText(/Brakuje pełnej listy/)).toBeVisible();
        expect(screen.queryByText(/Serwer pocztowy przyjął/)).toBeNull();
        await click("Wróć do szkicu");
        expect(screen.getAllByText(/Brakuje pełnej listy/)).toHaveLength(2);
    });
});
