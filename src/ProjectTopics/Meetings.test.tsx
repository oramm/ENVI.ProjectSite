import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Meetings } from "./Meetings";
import { MeetingArrangement, Step } from "./topicsApi";

const item: MeetingArrangement = { id: "a", number: "12.01", meetingNumber: 12, meetingAt: "2027-06-16T07:00:00Z", kind: "TASK", text: "Dostarczyć karty", side: "PERFORMER", person: "Jan Testowy", due: "2027-06-20", doneOn: null, closes: false, withdrawn: false, url: null };
const source = "Spotkanie nr 12 z 16.06.2027, ustalenie 12.01";
afterEach(() => { vi.unstubAllGlobals(); });
function show(items: MeetingArrangement[], steps: Partial<Step>[] = [], closed = false) {
    const calls = { onStep: vi.fn(), onCloseTopic: vi.fn(), onSaved: vi.fn(), onStale: vi.fn(), reload: vi.fn() };
    render(<Meetings items={items} failed={false} steps={steps as Step[]} closed={closed} contractId={10} topicId={1} today="2027-06-17" {...calls} />);
    return calls;
}

it("zadanie strony trafia do kroków jednym kliknięciem, z terminem i źródłem", async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ id: 5 }));
    vi.stubGlobal("fetch", fetch);
    const { onSaved } = show([item]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Dodaj jako krok: 12.01" })); });
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toMatchObject({ contractId: 10, topicId: 1, action: "Dostarczyć karty", partyName: "Jan Testowy, Wykonawca", dueDate: "2027-06-20", dueKind: "ustalony", sourceText: source });
    expect(onSaved).toHaveBeenCalled();
});

it("nasze zadanie otwiera formularz, a ustalenie kończące sprawę podaje podstawę zamknięcia", () => {
    const { onStep, onCloseTopic } = show([{ ...item, side: "INGENEER", closes: true }]);
    fireEvent.click(screen.getByRole("button", { name: "Dodaj jako krok: 12.01" }));
    expect(onStep).toHaveBeenCalledWith(expect.objectContaining({ sourceText: source, action: "Dostarczyć karty" }));
    fireEvent.click(screen.getByRole("button", { name: /Zamknij temat/ }));
    expect(onCloseTopic).toHaveBeenCalledWith(source + ": Dostarczyć karty");
});

it("nie proponuje drugi raz tego samego, uchylonego ani w zamkniętym temacie", () => {
    show([item], [{ sourceText: source }]);
    expect(screen.getByText("Jest w krokach tematu")).toBeVisible();
    show([{ ...item, id: "b", number: "12.02", withdrawn: true }, { ...item, id: "c", number: "12.03", kind: "POSITION" }]);
    show([{ ...item, id: "d", number: "12.04" }], [], true);
    expect(screen.queryByRole("button", { name: /Dodaj jako krok/ })).toBeNull();
});
