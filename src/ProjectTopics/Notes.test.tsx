import React from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MainSetup from "../React/MainSetupReact";
import { Notes } from "./Notes";

const stamp = "2026-12-27T10:00:00.000Z";
const note = (over: object = {}) => ({ id: 1, projectOurId: "PR.1", contractId: null, topicId: null, contractName: null, topicTitle: null, personId: 7, personName: "Anna Próbna", isByAgent: false,
    body: "Rozmowa z kierownikiem", tidyState: "TIDIED", version: 2, createdAt: stamp, updatedAt: stamp, photoIds: [], ...over });
let notes: ReturnType<typeof note>[];
let speech: boolean;
let answer: (path: string, method: string, body: any) => Response | undefined;
const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url, "http://x").pathname;
    const special = answer(path, init?.method ?? "GET", typeof init?.body === "string" ? JSON.parse(init.body) : init?.body);
    if (special) return special;
    if (init?.method === "POST") notes = [note({ id: 9, body: JSON.parse(String(init.body)).body }), ...notes];
    return Response.json(init?.method === "GET" ? { notes, total: notes.length, speech } : notes[0]);
});
const sent = (method: string) => fetch.mock.calls.filter(([, init]) => init?.method === method && typeof init.body === "string").map(([, init]) => JSON.parse(String(init!.body)));
const options = [{ key: "p", label: "Projekt · PR.1" }, { key: "c10", label: "Umowa · Roboty" }, { key: "t3", label: "Sprawa · Termin" }];
const open = () => act(async () => { render(<Notes project="PR.1" place="p" options={options} short={2} />); });
const click = (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
const field = () => screen.getByRole("textbox", { name: "Notatka robocza" });
const write = (value: string) => fireEvent.change(field(), { target: { value } });

beforeEach(() => {
    notes = [note()]; speech = false; answer = () => undefined;
    const memory = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); }, removeItem: (key: string) => { memory.delete(key); } });
    fetch.mockClear();
    vi.stubGlobal("fetch", fetch);
    vi.spyOn(MainSetup, "currentUser", "get").mockReturnValue({ enviId: 7 } as any);
});
afterEach(async () => {
    if (screen.queryByRole("textbox", { name: "Notatka robocza" })) write("");
    vi.unstubAllGlobals(); vi.restoreAllMocks();
});

it("zapisuje notatkę w wybranym miejscu, czyści pole i pokazuje ją na liście", async () => {
    await open();
    write("Ustalenia z budowy");
    fireEvent.change(screen.getByRole("combobox", { name: "Miejsce notatki" }), { target: { value: "c10" } });
    await click("Zapisz");
    expect(sent("POST")[0]).toMatchObject({ contractId: 10, body: "Ustalenia z budowy" });
    expect(field()).toHaveValue("");
    expect(within(screen.getByRole("list", { name: "Notatki robocze" })).getByText("Ustalenia z budowy")).toBeVisible();
});
it("tekst przeżywa zamknięcie i błąd, a ponowienie wysyła ten sam requestId", async () => {
    let broken = true;
    answer = (_path, method) => { if (method === "POST" && broken) throw new TypeError("sieć"); return undefined; };
    await open();
    write("Ważny wniosek");
    cleanup();
    await open();
    expect(field()).toHaveValue("Ważny wniosek");
    await click("Zapisz");
    expect(field()).toHaveValue("Ważny wniosek");
    broken = false;
    await click("Ponów zapis");
    const [first, second] = sent("POST");
    expect(second).toEqual(first);
    expect(field()).toHaveValue("");
});
it("cudzej notatki nie da się poprawić ani usunąć, a własną po potwierdzeniu", async () => {
    notes = [note(), note({ id: 2, personId: 8, personName: "Jan Inny", body: "Cudza" })];
    await open();
    expect(screen.getAllByRole("button", { name: "Popraw" })).toHaveLength(1);
    await click("Usuń");
    expect(fetch.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
    await act(async () => { fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Usuń" })); });
    expect(fetch.mock.calls.find(([, init]) => init?.method === "DELETE")![0]).toMatch(/v2\/notes\/1$/);
});
it("nagranie po błędzie można wysłać jeszcze raz, a tekst dopisuje się do pola", async () => {
    speech = true;
    const track = { stop: vi.fn() };
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [track] }) } }));
    vi.stubGlobal("MediaRecorder", class { state = "inactive"; mimeType = "audio/webm"; ondataavailable?: (event: object) => void; onstop?: () => void;
        start() { this.state = "recording"; } stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["x"]) }); this.onstop?.(); } });
    let broken = true;
    answer = path => !path.endsWith("/transcription") ? undefined : broken ? Response.json({ errorMessage: "Dyktowanie chwilowo nie działa." }, { status: 503 }) : Response.json({ text: "powiedziane" });
    await open();
    write("Napisane");
    await click("Dyktuj");
    expect(screen.getByRole("status")).toHaveTextContent("Nagrywam 0:00 z 5:00");
    expect(screen.getByRole("button", { name: "Zapisz" })).toBeDisabled();
    await click("Zakończ nagranie");
    expect(track.stop).toHaveBeenCalled();
    broken = false;
    await click("Wyślij nagranie ponownie");
    expect(field()).toHaveValue("Napisane\npowiedziane");
});
it("bez dyktowania na serwerze nie pokazuje mikrofonu, a przy 403 nie pokazuje notatek", async () => {
    await open();
    expect(screen.queryByRole("button", { name: "Dyktuj" })).toBeNull();
    cleanup();
    answer = () => Response.json({ errorMessage: "Brak dostępu" }, { status: 403 });
    await open();
    expect(screen.queryByRole("textbox")).toBeNull();
});
it("poprawka przeżywa zamknięcie panelu i zapisuje się na wersji, od której się zaczęła", async () => {
    await open();
    await click("Popraw");
    const edit = () => screen.getByRole("textbox", { name: "Treść notatki" });
    fireEvent.change(edit(), { target: { value: "Rozmowa z inspektorem" } });
    cleanup();
    await open();
    expect(edit()).toHaveValue("Rozmowa z inspektorem");
    await act(async () => { fireEvent.submit(screen.getByRole("form", { name: "Popraw notatkę" })); });
    expect(sent("PUT")).toEqual([{ project: "PR.1", body: "Rozmowa z inspektorem", version: 2 }]);
    expect(screen.queryByRole("textbox", { name: "Treść notatki" })).toBeNull();
});
it("zapis w toku blokuje pole także po ponownym otwarciu panelu", async () => {
    let finish!: (response: Response) => void;
    const waiting = new Promise<Response>(resolve => { finish = resolve; });
    answer = (_path, method) => method === "POST" ? waiting as unknown as Response : undefined;
    await open();
    write("Powolna sieć");
    await click("Zapisz");
    cleanup();
    await open();
    expect(field()).toBeDisabled();
    await act(async () => { finish(Response.json(note())); });
    expect(field()).toBeEnabled();
    expect(field()).toHaveValue("");
});
it("zgoda na mikrofon po zamknięciu panelu nie zaczyna nagrania", async () => {
    speech = true;
    const stop = vi.fn(), record = vi.fn();
    let allow!: (stream: object) => void;
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { mediaDevices: { getUserMedia: () => new Promise(resolve => { allow = resolve; }) } }));
    vi.stubGlobal("MediaRecorder", class { constructor() { record(); } });
    await open();
    await click("Dyktuj");
    cleanup();
    await act(async () => { allow({ getTracks: () => [{ stop }] }); });
    expect(stop).toHaveBeenCalledOnce();
    expect(record).not.toHaveBeenCalled();
});
