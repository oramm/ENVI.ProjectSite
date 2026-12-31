import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RepositoryReact from "../React/RepositoryReact";
import * as api from "./correspondenceApi";
import { MessageView } from "./MessageView";
import { dispatchApi, Dispatch } from "./dispatchApi";

const mocks = vi.hoisted(() => ({ fetchThread: vi.fn(), confirmSent: vi.fn() }));
vi.mock("./correspondenceApi", async importOriginal => ({
    ...(await importOriginal<typeof import("./correspondenceApi")>()),
    fetchThread: mocks.fetchThread, confirmSent: mocks.confirmSent,
}));

const base = { id: 5, subject: "Temat", from: "a@example.org", to: "b@example.org", date: "2026-12-01T10:00:00Z", _mailbox: { id: 1, address: "p@example.org", projectOurId: "ABC" } };

describe("MessageView", () => {
    it("bez replyFrom pokazuje treść bez akcji i adresu odpowiedzi", async () => {
        mocks.fetchThread.mockResolvedValue([{ ...base, replyFrom: null, body: "Widoczna treść" }]);
        render(<MessageView messageId={5} onChanged={vi.fn()} />);
        expect(await screen.findByText("Widoczna treść")).toBeInTheDocument();
        expect(screen.queryAllByRole("button", { name: /Odpowiedz|Przekaż/ })).toHaveLength(0);
        expect(screen.queryByText(/Odpowiesz ze skrzynki/)).toBeNull();
    });

    it.each([["Odpowiedz", "REPLY"], ["Odpowiedz wszystkim", "REPLY_ALL"], ["Przekaż", "FORWARD"]])(
        "%s tworzy szkic ze skrzynki źródłowej", async (label, kind) => {
            const create = vi.spyOn(dispatchApi, "create").mockResolvedValue({ id: 41 } as Dispatch);
            mocks.fetchThread.mockResolvedValue([{ ...base, replyFrom: { mailboxId: 8, address: "inna@example.org" } }]);
            render(<MessageView messageId={5} scope={base._mailbox} viewedMailboxId={1} onChanged={vi.fn()} />);
            const button = await screen.findByRole("button", { name: label });
            expect(screen.getByText(/Odpowiesz ze skrzynki/)).toHaveTextContent("Odpowiesz ze skrzynki: inna@example.org");
            await act(async () => { button.click(); });
            expect(create).toHaveBeenCalledWith({ sourceMailId: 5, mailboxId: 8, kind });
            expect(window.location.hash).toBe("#/correspondence/dispatch/41");
        });
    beforeEach(() => { vi.clearAllMocks(); vi.spyOn(RepositoryReact, "request").mockResolvedValue([]); });

    it("409 potwierdzenia kopii PS wyświetla powód i nie ponawia akcji", async () => {
        mocks.fetchThread.mockResolvedValue([{ ...base, _sentMatch: { level: "HIGH", letterId: 9, mailboxId: 3, locationId: 31 } }]);
        const reason = "Ta wiadomość wyszła z PS. Status pisma zmienia tylko wysyłka pisma z PS, nie mail roboczy.";
        mocks.confirmSent.mockRejectedValueOnce(Object.assign(Error(reason), { status: 409 }));
        render(<MessageView messageId={5} scope={base._mailbox} onChanged={vi.fn()} />);
        (await screen.findByText("Potwierdź")).click();
        expect(await screen.findByText(reason)).toBeVisible();
        expect(mocks.confirmSent).toHaveBeenCalledTimes(1);
    });

    it("HTML maila w iframe z sandbox allow-popups, bez skryptów i bez same-origin, z CSP w srcDoc", async () => {
        mocks.fetchThread.mockResolvedValue([{ ...base, html: "<p onclick='x()'>Treść</p><script>alert(1)</script>" }]);
        render(<MessageView messageId={5} scope={base._mailbox} onChanged={vi.fn()} />);
        const frame = await screen.findByTitle("Treść wiadomości");
        expect(frame.getAttribute("sandbox")).toBe("allow-popups");
        const doc = frame.getAttribute("srcdoc")!;
        expect(doc).toContain("Content-Security-Policy");
        expect(doc).toContain("Treść");
        expect(doc).not.toMatch(/<script|onclick/);
    });

    it("bez HTML pokazuje tekst, a propozycję wysłania potwierdza jednym kliknięciem", async () => {
        mocks.fetchThread.mockResolvedValue([{ ...base, body: "Zwykły tekst", _sentMatch: { level: "HIGH", letterId: 9, letterNumber: "7093", mailboxId: 3, locationId: 31, to: "klient@example.org" } }]);
        mocks.confirmSent.mockResolvedValue({});
        render(<MessageView messageId={5} scope={base._mailbox} onChanged={vi.fn()} />);
        expect(await screen.findByText("Zwykły tekst")).toBeInTheDocument();
        expect(screen.queryByTitle("Treść wiadomości")).toBeNull();
        expect(screen.getByText(/Mail leży w Wysłanych skrzynki projektu/)).toBeInTheDocument();
        screen.getByText("Potwierdź").click();
        await waitFor(() => expect(mocks.confirmSent).toHaveBeenCalledWith(5, 9, 31, 3));
    });

    it("r5 B3: propozycja pokazuje podpisanych adresatów kopii w Wysłanych (nie adresatów z nagłówka) i odsyła jej numer", async () => {
        mocks.fetchThread.mockResolvedValue([{ ...base, to: "kopia-in@example.org", body: "x",
            _sentMatch: { level: "HIGH", letterId: 9, letterNumber: "7093", mailboxId: 4, locationId: 44, to: "Klient <klient@example.org>", cc: "dw@example.org" } }]);
        mocks.confirmSent.mockResolvedValue({});
        render(<MessageView messageId={5} scope={base._mailbox} viewedMailboxId={2} onChanged={vi.fn()} />);
        const recipients = await screen.findByLabelText("Adresaci kopii w Wysłanych");
        expect(recipients).toHaveTextContent("Do (wg kopii w Wysłanych): Klient <klient@example.org>");
        expect(recipients).toHaveTextContent("DW (wg kopii w Wysłanych): dw@example.org");
        expect(recipients).not.toHaveTextContent("kopia-in@example.org");
        screen.getByText("Potwierdź").click();
        await waitFor(() => expect(mocks.confirmSent).toHaveBeenCalledWith(5, 9, 44, 4));
    });

    it("r5 B3: propozycja bez numeru kopii nie pokazuje przycisku potwierdzenia", async () => {
        mocks.fetchThread.mockResolvedValue([{ ...base, body: "x", _sentMatch: { level: "HIGH", letterId: 9, letterNumber: "7093" } }]);
        render(<MessageView messageId={5} scope={base._mailbox} onChanged={vi.fn()} />);
        expect(await screen.findByText("x")).toBeInTheDocument();
        expect(screen.queryByText("Potwierdź")).toBeNull();
    });

    it("szczegóły używają oglądanej skrzynki, potwierdzenie używa skrzynki propozycji", async () => {
        mocks.fetchThread.mockResolvedValue([{ ...base, body: "x", _sentMatch: { level: "HIGH", letterId: 9, letterNumber: "7093", mailboxId: 3, locationId: 31, to: "klient@example.org" } }]);
        mocks.confirmSent.mockResolvedValue({});
        render(<MessageView messageId={5} scope={base._mailbox} viewedMailboxId={2} onChanged={vi.fn()} />);
        (await screen.findByText("Potwierdź")).click();
        await waitFor(() => expect(mocks.confirmSent).toHaveBeenCalledWith(5, 9, 31, 3));
        expect(mocks.fetchThread).toHaveBeenCalledWith(5, 2);
    });

    it("r3 pkt 10: zapis na A zakończony po przejściu do B nie przeładowuje wątku A w miejsce B", async () => {
        let finishSave: (v: unknown) => void = () => undefined;
        mocks.confirmSent.mockImplementation(() => new Promise(resolve => { finishSave = resolve; }));
        mocks.fetchThread.mockImplementation(async (id: number) => id === 5
            ? [{ ...base, subject: "Stara", body: "a", _sentMatch: { level: "HIGH", letterId: 9, letterNumber: "7093", mailboxId: 3, locationId: 31, to: "klient@example.org" } }]
            : [{ ...base, id: 6, subject: "Nowa", body: "b" }]);
        const onChanged = vi.fn();
        const view = render(<MessageView messageId={5} scope={base._mailbox} onChanged={onChanged} />);
        (await screen.findByText("Potwierdź")).click();
        view.rerender(<MessageView messageId={6} scope={base._mailbox} onChanged={onChanged} />);
        expect(await screen.findByText("Nowa")).toBeInTheDocument();
        mocks.fetchThread.mockClear();
        await act(async () => finishSave({}));
        await waitFor(() => expect(onChanged).toHaveBeenCalled()); // lista odświeżona
        expect(mocks.fetchThread).not.toHaveBeenCalledWith(5, undefined);
        expect(screen.queryByText("Stara")).toBeNull();
        expect(screen.getByText("Nowa")).toBeInTheDocument();
    });

    it("r4 P2 4.5: zapis zakończony po zmianie oglądanej skrzynki (ta sama wiadomość) nie przeładowuje wątku ze starą skrzynką", async () => {
        let finishSave: (v: unknown) => void = () => undefined;
        mocks.confirmSent.mockImplementation(() => new Promise(resolve => { finishSave = resolve; }));
        mocks.fetchThread.mockImplementation(async (_id: number, mailboxId?: number) => mailboxId === 1
            ? [{ ...base, subject: "Skrzynka 1", body: "a", _sentMatch: { level: "HIGH", letterId: 9, letterNumber: "7093", mailboxId: 3, locationId: 31, to: "klient@example.org" } }]
            : [{ ...base, subject: "Skrzynka 2", body: "b" }]);
        const onChanged = vi.fn();
        const view = render(<MessageView messageId={5} scope={base._mailbox} viewedMailboxId={1} onChanged={onChanged} />);
        (await screen.findByText("Potwierdź")).click();
        view.rerender(<MessageView messageId={5} scope={base._mailbox} viewedMailboxId={2} onChanged={onChanged} />);
        expect(await screen.findByText("Skrzynka 2")).toBeInTheDocument();
        mocks.fetchThread.mockClear();
        await act(async () => finishSave({}));
        await waitFor(() => expect(onChanged).toHaveBeenCalled());
        expect(mocks.fetchThread).not.toHaveBeenCalledWith(5, 1);
        expect(screen.queryByText("Skrzynka 1")).toBeNull();
        expect(screen.getByText("Skrzynka 2")).toBeInTheDocument();
    });

    it("pkt 7: sprawy skrzynki projektu pobierane po oznaczeniu projektu (ProjectOurId), błąd listy widoczny", async () => {
        const request = vi.spyOn(RepositoryReact, "request").mockImplementation(async (route: string) => {
            if (route === "cases") throw new Error("Brak uprawnień");
            return [];
        });
        mocks.fetchThread.mockResolvedValue([{ ...base, body: "x" }]);
        render(<MessageView messageId={5} scope={{ ...base._mailbox, projectId: 112 }} onChanged={vi.fn()} />);
        expect(await screen.findByText(/Nie udało się pobrać listy spraw: Brak uprawnień/)).toBeInTheDocument();
        expect(request).toHaveBeenCalledWith("cases", "POST", { orConditions: [{ projectId: "ABC" }] });
    });

    it("pkt 18: wolniejsza odpowiedź poprzednio klikniętej wiadomości nie zastępuje bieżącej", async () => {
        let resolveOld: (v: unknown) => void = () => undefined;
        mocks.fetchThread.mockImplementation((id: number) => id === 5
            ? new Promise(resolve => { resolveOld = resolve; })
            : Promise.resolve([{ ...base, id: 6, subject: "Nowa", body: "nowa" }]));
        const view = render(<MessageView messageId={5} scope={base._mailbox} onChanged={vi.fn()} />);
        view.rerender(<MessageView messageId={6} scope={base._mailbox} onChanged={vi.fn()} />);
        expect(await screen.findByText("Nowa")).toBeInTheDocument();
        await act(async () => resolveOld([{ ...base, subject: "Stara", body: "stara" }]));
        expect(screen.queryByText("Stara")).toBeNull();
        expect(screen.getByText("Nowa")).toBeInTheDocument();
    });

    it.each([["CARRIES", "Mail zawiera pismo"], ["ABOUT", "Mail dotyczy pisma"]])("przypisuje pismo z wybranym powodem: %s", async (role, label) => {
        vi.spyOn(RepositoryReact, "request").mockImplementation(async route => (route === "contractsLetters" ? [{ id: 9, number: "7093", isOur: true }] : []) as never);
        const save = vi.spyOn(api, "setMessageLetter").mockResolvedValue({} as never);
        mocks.fetchThread.mockResolvedValue([{ ...base, body: "x" }]);
        render(<MessageView messageId={5} scope={base._mailbox} onChanged={vi.fn()} />);
        const select = await screen.findByLabelText("Jak mail wiąże się z pismem");
        fireEvent.change(select, { target: { value: role } });
        expect(select).toHaveDisplayValue(label);
        const picker = screen.getByLabelText("Przypisz pismo…");
        fireEvent.focus(picker);
        fireEvent.change(picker, { target: { value: "7093" } });
        fireEvent.click(await screen.findByRole("option", { name: "7093" }));
        await waitFor(() => expect(save).toHaveBeenCalledWith(5, 9, { role }));
    });

    it("pkt 19: sprawy z pisma nie da się odpiąć w mailu", async () => {
        mocks.fetchThread.mockResolvedValue([{ ...base, body: "x", _case: { id: 20, name: "S20", fromLetter: true } }]);
        render(<MessageView messageId={5} scope={base._mailbox} onChanged={vi.fn()} />);
        expect(await screen.findByText(/z powiązanego pisma/)).toBeInTheDocument();
        expect(screen.queryByText("Odepnij")).toBeNull();
    });
});
