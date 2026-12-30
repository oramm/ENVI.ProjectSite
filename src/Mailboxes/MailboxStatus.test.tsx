import React, { StrictMode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MailboxStatus, useMailboxConfirmation } from "./MailboxStatus";
import { MailboxRecord } from "./mailboxesService";

const mocks = vi.hoisted(() => ({ action: vi.fn(), onSaved: vi.fn() }));
vi.mock("./mailboxesService", () => ({ mailboxAction: mocks.action, fetchMailboxes: vi.fn() }));
const ACTIVE: MailboxRecord = { id: 3, code: "chc-01", address: "chc.01@envi.com.pl", projectId: 4,
    contractId: null, agentCopyStatus: "PENDING", agentCopyLastError: null, statusCode: "ACTIVE", lastError: null };

describe("stan skrzynki i jednorazowe hasło", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.setItem("Current User", JSON.stringify({ userName: "Tester", systemRoleName: "ENVI_EMPLOYEE" }));
    });
    it.each(["ENVI_COOPERATOR", "EXTERNAL_USER"])("%s pracuje bez haseł i zarządzania kopią", role => {
        sessionStorage.setItem("Current User", JSON.stringify({ userName: "Tester", systemRoleName: role }));
        render(<MailboxStatus initialMailbox={{ ...ACTIVE, contractId: 7 }} showInitialPassword />);
        expect(mocks.action).not.toHaveBeenCalled();
        expect(screen.queryByText(/Zmień hasło|Przenieś skrzynkę|Ponów/)).toBeNull();
    });
    it("po rejestracji pobiera hasło raz, także przy powtórzeniu efektu React", async () => {
        mocks.action.mockResolvedValue({ password: "Jednorazowe12345" });
        const { rerender } = render(<StrictMode><MailboxStatus initialMailbox={ACTIVE} showInitialPassword /></StrictMode>);
        await waitFor(() => expect(screen.getByLabelText("Nowe hasło skrzynki")).toHaveValue("Jednorazowe12345"));
        expect(mocks.action).toHaveBeenCalledTimes(1);
        expect(mocks.action).toHaveBeenCalledWith(3, "password");
        expect(screen.getByText("Zapisz teraz - PS go nie pamięta i nie pokaże ponownie")).toBeInTheDocument();
        fireEvent.click(screen.getByText("Ukryj hasło"));
        rerender(<StrictMode><MailboxStatus initialMailbox={ACTIVE} showInitialPassword /></StrictMode>);
        expect(screen.queryByLabelText("Nowe hasło skrzynki")).toBeNull();
        expect(mocks.action).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(sessionStorage)).not.toContain("Jednorazowe12345");
        expect(JSON.stringify(localStorage)).not.toContain("Jednorazowe12345");
    });
    it("kopię ponawia osobno, pokazuje SET i nie zmienia hasła skrzynki", async () => {
        mocks.action.mockResolvedValue({ ...ACTIVE, agentCopyStatus: "SET", agentCopyLastError: null });
        render(<MailboxStatus initialMailbox={{ ...ACTIVE, agentCopyLastError: "Brak konfiguracji kopii" }} />);
        expect(screen.getByText("Kopia dla agenta nie ustawiona: Brak konfiguracji kopii")).toBeInTheDocument();
        fireEvent.click(screen.getByText("Ponów kopię"));
        await waitFor(() => expect(screen.getByText("Kopia dla agenta: ustawiona")).toBeInTheDocument());
        expect(mocks.action.mock.calls).toEqual([[3, "agentCopy"]]);
        expect(screen.queryByText("Ponów kopię")).toBeNull();
        expect(screen.queryByLabelText("Nowe hasło skrzynki")).toBeNull();
    });
    it("nieudane ponowienie kopii zachowuje ACTIVE i komunikat, bez hasła", async () => {
        mocks.action.mockResolvedValue({ ...ACTIVE, agentCopyLastError: "Serwer poczty odrzucił operację" });
        render(<MailboxStatus initialMailbox={ACTIVE} />);
        fireEvent.click(screen.getByText("Ponów kopię"));
        await waitFor(() => expect(screen.getByText("Kopia dla agenta nie ustawiona: Serwer poczty odrzucił operację")).toBeInTheDocument());
        expect(screen.getByText("Założona")).toBeInTheDocument();
        expect(screen.getByText("Ponów kopię")).not.toBeDisabled();
        expect(mocks.action.mock.calls).toEqual([[3, "agentCopy"]]);
    });
    it("zwykły widok skrzynki nie zmienia hasła", () => {
        render(<MailboxStatus initialMailbox={ACTIVE} />);
        expect(mocks.action).not.toHaveBeenCalled();
        expect(screen.queryByLabelText("Nowe hasło skrzynki")).toBeNull();
    });
    it("ponawia założenie i pokazuje nowe hasło po sukcesie", async () => {
        mocks.action.mockResolvedValueOnce(ACTIVE).mockResolvedValueOnce({ password: "Nowe123456789012" });
        render(<MailboxStatus initialMailbox={{ ...ACTIVE, statusCode: "PENDING", lastError: "Brak konfiguracji" }} showInitialPassword />);
        expect(screen.getByText("Do założenia: Brak konfiguracji")).toBeInTheDocument();
        fireEvent.click(screen.getByText("Ponów"));
        await waitFor(() => expect(screen.getByLabelText("Nowe hasło skrzynki")).toHaveValue("Nowe123456789012"));
        expect(mocks.action.mock.calls).toEqual([[3, "provision"], [3, "password"]]);
        expect(screen.getByText("Założona")).toBeInTheDocument();
    });
    it("odrzucone ponowienie pozostawia komunikat i nie żąda hasła", async () => {
        mocks.action.mockResolvedValue({ ...ACTIVE, statusCode: "PENDING", lastError: "Zajęty adres" });
        render(<MailboxStatus initialMailbox={{ ...ACTIVE, statusCode: "PENDING" }} />);
        fireEvent.click(screen.getByText("Ponów"));
        await waitFor(() => expect(screen.getByText("Do założenia: Zajęty adres")).toBeInTheDocument());
        expect(mocks.action).toHaveBeenCalledTimes(1);
    });
    it("pokazuje bezpieczny błąd zmiany hasła i pozwala ponowić", async () => {
        mocks.action.mockRejectedValue(new Error("Brak połączenia z serwerem poczty"));
        render(<MailboxStatus initialMailbox={ACTIVE} showInitialPassword />);
        await waitFor(() => expect(screen.getByText("Brak połączenia z serwerem poczty")).toBeInTheDocument());
        expect(screen.queryByLabelText("Nowe hasło skrzynki")).toBeNull();
        expect(screen.getByText("Zmień hasło")).not.toBeDisabled();
    });
    it("przenosi skrzynkę kontraktu do projektu bez zmiany hasła", async () => {
        mocks.action.mockResolvedValue(ACTIVE);
        render(<MailboxStatus initialMailbox={{ ...ACTIVE, contractId: 8, projectId: null }} />);
        fireEvent.click(screen.getByText("Przenieś skrzynkę do projektu"));
        await waitFor(() => expect(screen.queryByText("Przenieś skrzynkę do projektu")).toBeNull());
        expect(mocks.action.mock.calls).toEqual([[3, "project"]]);
    });
    it("zamyka potwierdzenie razem z hasłem, a istniejąca skrzynka nie resetuje hasła", async () => {
        function Harness() {
            const { onSaved, confirmation } = useMailboxConfirmation<{ id: number }>(mocks.onSaved);
            return <><button onClick={() => void onSaved({ id: 12, _mailbox: ACTIVE, _mailboxCreated: false } as any)}>Zapisz</button>{confirmation}</>;
        }
        render(<Harness />);
        fireEvent.click(screen.getByText("Zapisz"));
        await waitFor(() => expect(screen.getByText("Skrzynka e-mail po rejestracji")).toBeInTheDocument());
        expect(mocks.action).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText("Zamknij"));
        await waitFor(() => expect(screen.queryByText("Skrzynka e-mail po rejestracji")).toBeNull());
    });
    it("nowa skrzynka w potwierdzeniu otrzymuje hasło i zapomina je po zamknięciu", async () => {
        mocks.action.mockResolvedValue({ password: "TylkoRaz12345678" });
        function Harness() {
            const { onSaved, confirmation } = useMailboxConfirmation<{ id: number }>(mocks.onSaved);
            return <><button onClick={() => void onSaved({ id: 12, _mailbox: ACTIVE, _mailboxCreated: true } as any)}>Zapisz</button>{confirmation}</>;
        }
        render(<Harness />);
        fireEvent.click(screen.getByText("Zapisz"));
        await waitFor(() => expect(screen.getByLabelText("Nowe hasło skrzynki")).toHaveValue("TylkoRaz12345678"));
        fireEvent.click(screen.getByText("Zamknij"));
        await waitFor(() => expect(screen.queryByLabelText("Nowe hasło skrzynki")).toBeNull());
        expect(mocks.action).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(mocks.onSaved.mock.calls)).not.toContain("TylkoRaz12345678");
    });
    it("hasło od PS: 'Zmień hasło' dopiero po potwierdzeniu, bez hasła na ekranie i bez wiersza kopii", async () => {
        const managed: MailboxRecord = { ...ACTIVE, agentCopyStatus: "NONE", passwordVersion: 2 };
        mocks.action.mockResolvedValue({ ...managed, passwordVersion: 3 });
        render(<MailboxStatus initialMailbox={managed} showInitialPassword />);
        expect(screen.getByText("Założona · hasło wydaje PS")).toBeInTheDocument();
        expect(screen.queryByText(/Kopia dla agenta/)).toBeNull();
        expect(screen.queryByText("Ponów kopię")).toBeNull();
        expect(mocks.action).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText("Zmień hasło"));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Zmienić hasło chc.01@envi.com.pl?")).toBeInTheDocument();
        expect(within(dialog).getByText("PS zmieni hasło na serwerze poczty i sam rozda nowe komputerom osób z dostępem.")).toBeInTheDocument();
        expect(mocks.action).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Zmień hasło" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(mocks.action.mock.calls).toEqual([[3, "password"]]);
        expect(screen.queryByLabelText("Nowe hasło skrzynki")).toBeNull();
    });
    it("założenie skrzynki z hasłem od PS nie zmienia hasła zaraz po założeniu", async () => {
        mocks.action.mockResolvedValue({ ...ACTIVE, agentCopyStatus: "NONE", passwordVersion: 1 });
        render(<MailboxStatus initialMailbox={{ ...ACTIVE, statusCode: "PENDING" }} showInitialPassword />);
        fireEvent.click(screen.getByText("Ponów"));
        await waitFor(() => expect(screen.getByText("Założona · hasło wydaje PS")).toBeInTheDocument());
        expect(mocks.action.mock.calls).toEqual([[3, "provision"]]);
        expect(screen.queryByLabelText("Nowe hasło skrzynki")).toBeNull();
    });
});
