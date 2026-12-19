import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import MainSetup from "../../React/MainSetupReact";
import { SigningApi } from "../../Signing/SigningApi";
import { invalidateLetterSignatures, prepareLetterSignatures, resetLetterSignaturesStore, useLetterSignatures } from "./letterSignaturesStore";

function Probe() {
    const entry = useLetterSignatures(7);
    return <span>{entry === undefined ? "czeka" : "wiadomo"}</span>;
}

describe("podpisy pism na liscie (DOSTEP-1)", () => {
    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
        resetLetterSignaturesStore();
    });

    function lista(role: string) {
        vi.spyOn(MainSetup, "currentUserOrNull", "get").mockReturnValue({ systemRoleName: role } as any);
        const spy = vi.spyOn(SigningApi, "summarizeSignatures").mockResolvedValue({ summary: {} } as any);
        render(<Probe />);
        return spy;
    }

    it("duży rejestr nie powtarza dalszej partii podczas oczekiwania na pierwsze 500 podpisów", async () => {
        vi.useFakeTimers();
        try {
            let finish!: () => void;
            const spy = lista("ENVI_EMPLOYEE");
            spy.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ summary: {} }); }));
            const records = Array.from({ length: 536 }, (_, i) => ({ id: i + 1, isOur: true }));
            prepareLetterSignatures(records);
            await vi.advanceTimersByTimeAsync(50);
            prepareLetterSignatures(records);
            await vi.advanceTimersByTimeAsync(50);
            expect(spy).toHaveBeenCalledTimes(1);
            await act(async () => finish());
            expect(spy.mock.calls.map(([ids]) => ids.length)).toEqual([500, 36]);
        } finally {
            vi.useRealTimers();
        }
    });

    it("duży rejestr odrzuca unieważnioną odpowiedź i ponawia tylko jej ID po zwolnieniu", async () => {
        vi.useFakeTimers();
        try {
            let finish!: () => void;
            const spy = lista("ENVI_EMPLOYEE");
            spy.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ summary: {} }); }));
            prepareLetterSignatures([{ id: 8, isOur: true }]);
            await vi.advanceTimersByTimeAsync(50);
            act(() => invalidateLetterSignatures(7));
            await vi.advanceTimersByTimeAsync(50);
            expect(spy.mock.calls).toEqual([[[7, 8]]]);
            await act(async () => finish());
            expect(screen.getByText("czeka")).toBeTruthy();
            await act(async () => vi.advanceTimersByTimeAsync(50));
            expect(spy.mock.calls).toEqual([[[7, 8]], [[7]]]);
            expect(screen.getByText("wiadomo")).toBeTruthy();
        } finally {
            vi.useRealTimers();
        }
    });

    it("rola zakresowa nie pyta serwera (trasa zamknieta, byłoby 403)", async () => {
        const spy = lista("ENVI_COOPERATOR");
        await waitFor(() => expect(screen.getByText("wiadomo")).toBeTruthy());
        expect(spy).not.toHaveBeenCalled();
    });

    it("pracownik ENVI pyta jak dotad", async () => {
        const spy = lista("ENVI_EMPLOYEE");
        await waitFor(() => expect(spy).toHaveBeenCalledWith([7]));
    });
});
