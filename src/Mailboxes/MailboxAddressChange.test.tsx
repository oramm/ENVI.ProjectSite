import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MailboxAddressChange } from "./MailboxAddressChange";

const mocks = vi.hoisted(() => ({ change: vi.fn(), history: vi.fn() }));
vi.mock("./mailboxAddressService", () => ({ changeMailboxAddress: mocks.change, fetchAddressHistory: mocks.history }));
const change = (extra = {}) => ({ id: 1, oldAddress: "stary@envi.com.pl", newAddress: "nowy@envi.com.pl", statusCode: "DONE",
    detail: null, startedAt: "2026-12-16T10:00:00Z", finishedAt: "2026-12-16T10:01:00Z", ...extra });

describe("zmiana adresu skrzynki", () => {
    beforeEach(() => vi.clearAllMocks());
    it("pokazuje poprzednie adresy i opis skutków przed potwierdzeniem, wysyła nowy adres", async () => {
        mocks.history.mockResolvedValue([change()]);
        mocks.change.mockResolvedValue(change({ id: 2, statusCode: "IN_PROGRESS", newAddress: "inny@envi.com.pl", finishedAt: null }));
        render(<MailboxAddressChange mailboxId={3} address="nowy@envi.com.pl" onFinished={vi.fn()} />);
        await waitFor(() => expect(screen.getByText(/stary@envi.com.pl/)).toBeInTheDocument());
        fireEvent.click(screen.getByText("Zmień adres"));
        expect(screen.getByText(/Hasło skrzynki się nie zmienia/)).toBeInTheDocument();
        expect(screen.getByText(/zostanie przekierowaniem/)).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText("Nowy adres skrzynki"), { target: { value: "Inny@envi.com.pl" } });
        fireEvent.click(screen.getAllByText("Zmień adres").pop()!);
        await waitFor(() => expect(mocks.change).toHaveBeenCalledWith(3, "inny@envi.com.pl"));
        await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Zmieniam adres na inny@envi.com.pl"));
    });
    it("stan do wyjaśnienia pokazuje opis i pozwala wznowić", async () => {
        mocks.history.mockResolvedValue([change({ statusCode: "UNCLEAR", detail: "Niezgodność w INBOX.", finishedAt: null })]);
        render(<MailboxAddressChange mailboxId={3} address="stary@envi.com.pl" onFinished={vi.fn()} />);
        await waitFor(() => expect(screen.getByText("Niezgodność w INBOX.")).toBeInTheDocument());
        expect(screen.getByText("Wznów zmianę adresu")).toBeInTheDocument();
    });
});
