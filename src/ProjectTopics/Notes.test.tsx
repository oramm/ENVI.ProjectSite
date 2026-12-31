import React from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MainSetup from "../React/MainSetupReact";
import { DictationProvider, MicButton } from "./Dictation";
import { Notes } from "./Notes";

const stamp = "2026-12-27T10:00:00.000Z";
const note = (over: object = {}) => ({ id: 1, projectOurId: "PR.1", contractId: null, topicId: null, contractName: null, topicTitle: null, personId: 7, personName: "Anna Próbna", isByAgent: false,
    body: "Rozmowa z kierownikiem", tidyState: "TIDIED", version: 2, createdAt: stamp, updatedAt: stamp, photoIds: [], ...over });
let notes: ReturnType<typeof note>[];
let speech: boolean;
let tidy: string;
let answer: (path: string, method: string, body: any) => Response | undefined;
const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url, "http://x").pathname;
    const special = answer(path, init?.method ?? "GET", typeof init?.body === "string" ? JSON.parse(init.body) : init?.body);
    if (special) return special;
    if (init?.method === "POST") notes = [note({ id: 9, tidyState: tidy, ...JSON.parse(String(init.body)) }), ...notes];
    const only = new URL(url, "http://x").searchParams.get("only");
    return Response.json(init?.method === "GET" ? { notes: notes.filter(item => !only || (only === "topics") === !!item.topicId), total: notes.length, speech } : notes[0]);
});
const sent = (method: string) => fetch.mock.calls.filter(([, init]) => init?.method === method && typeof init.body === "string").map(([, init]) => JSON.parse(String(init!.body)));
const board = { contracts: [{ id: 10, projectOurId: "PR.1" }], topics: [{ id: 3, contractId: 10, title: "Termin" }, { id: 4, contractId: 10, title: "Roszczenie" }] } as any;
const onTopic = vi.fn(), onShow = vi.fn();
const open = (place = "p", label = "Cały projekt") => act(async () => { render(<DictationProvider project="PR.1" board={board} onShow={onShow}>
    <Notes project="PR.1" place={place} label={label} short={2} onTopic={onTopic} /><MicButton project="PR.1" place="t4" label="Roszczenie" /></DictationProvider>); });
const click = (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
const field = () => screen.getByRole("textbox", { name: "Notatka robocza" });
const write = (value: string) => fireEvent.change(field(), { target: { value } });

beforeEach(() => {
    notes = [note()]; speech = false; tidy = "KEPT"; answer = () => undefined;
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

it("zapisuje notatkę tam, gdzie ją pisano, czyści pole i pokazuje ją na liście", async () => {
    await open("t3", "Termin");
    write("Ustalenia z budowy");
    await click("Zapisz");
    expect(sent("POST")[0]).toMatchObject({ topicId: 3, body: "Ustalenia z budowy" });
    expect(field()).toHaveValue("");
    expect(within(screen.getByRole("list", { name: "Notatki robocze" })).getByText("Ustalenia z budowy")).toBeVisible();
});
it("lista projektu mówi przy każdej notatce, czego dotyczy, otwiera jej kartę i daje się zawęzić", async () => {
    notes = [note({ id: 3, topicId: 3, contractId: 10, topicTitle: "Termin", body: "O terminie" }), note({ id: 2, contractId: 10, contractName: "Roboty", body: "O umowie" }), note()];
    await open();
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(1);
    expect(screen.getByText("Umowa: Roboty")).toBeVisible();
    expect(screen.getByText("Cały projekt")).toBeVisible();
    await click("Temat: Termin");
    expect(onTopic).toHaveBeenCalledWith(3);
    await click("W tematach");
    expect(screen.getByText("O terminie")).toBeVisible();
    expect(screen.queryByText("O umowie")).toBeNull();
});
it("notatkę inspektora z telefonu widać od razu, także gdy serwer nie zna jeszcze oznaczenia przy innych", async () => {
    notes = [note({ id: 2, personId: 20, personName: "Iwo Próbny", fromInspector: true, contractId: 10, contractName: "Roboty", body: "Wykop zalany" }), note()];
    await open();
    const rows = within(screen.getByRole("list", { name: "Notatki robocze" })).getAllByRole("listitem");
    expect(within(rows[0]).getByText("Inspektor")).toBeVisible();
    expect(within(rows[0]).queryByRole("button", { name: "Popraw" })).toBeNull();
    expect(within(rows[1]).queryByText("Inspektor")).toBeNull();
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
/** Mikrofon, który nagrywa od razu; `allow` = zgoda przyjdzie później. */
function microphone(allow?: Promise<void>) {
    const track = { stop: vi.fn() }, record = vi.fn();
    speech = true;
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { mediaDevices: { getUserMedia: async () => { await allow; return { getTracks: () => [track] }; } } }));
    vi.stubGlobal("MediaRecorder", class { state = "inactive"; mimeType = "audio/webm"; ondataavailable?: (event: object) => void; onstop?: () => void; constructor() { record(); }
        start() { this.state = "recording"; } stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["x"]) }); this.onstop?.(); } });
    return { track, record };
}
const says = (text: string) => { answer = path => path.endsWith("/transcription") ? Response.json({ text }) : undefined; };
const dock = () => within(screen.getByRole("region", { name: "Dyktowanie notatki" }));
const press = (name: string) => act(async () => { fireEvent.click(dock().getByRole("button", { name })); });

it("nagranie z kafelka po błędzie wysyła się ponownie i samo zapisuje notatkę tej karty", async () => {
    const { track } = microphone();
    let broken = true;
    answer = path => !path.endsWith("/transcription") ? undefined : broken ? Response.json({ errorMessage: "Dyktowanie chwilowo nie działa." }, { status: 503 }) : Response.json({ text: "powiedziane" });
    await open();
    write("Napisane");
    await click("Dyktuj notatkę: Roszczenie");
    expect(dock().getByText("Słucham", { selector: "b" })).toBeVisible();
    expect(dock().getByRole("combobox")).toHaveValue("t4");
    // Drugie nagranie naraz nie rusza.
    await click("Dyktuj notatkę: Cały projekt");
    expect(dock().getByRole("combobox")).toHaveValue("t4");
    await click("Zakończ nagranie");
    expect(track.stop).toHaveBeenCalled();
    expect(dock().getByRole("alert")).toHaveTextContent("Dyktowanie chwilowo nie działa.");
    broken = false;
    await press("Wyślij ponownie");
    expect(sent("POST")).toEqual([expect.objectContaining({ topicId: 4, body: "powiedziane" })]);
    expect(dock().getByText("✓ Notatka gotowa")).toBeVisible();
    expect(field()).toHaveValue("Napisane");
    await press("Pokaż na liście");
    expect(onShow).toHaveBeenCalledWith("PR.1", "t4");
    expect(screen.queryByRole("region")).toBeNull();
});
it("miejsce da się zmienić w trakcie mówienia, a porzucone nagranie nigdzie nie idzie", async () => {
    microphone();
    says("o całości");
    await open();
    await click("Dyktuj notatkę: Roszczenie");
    fireEvent.change(dock().getByRole("combobox"), { target: { value: "p" } });
    await press("Gotowe");
    expect(sent("POST")[0]).toMatchObject({ project: "PR.1", body: "o całości" });
    fetch.mockClear();
    await click("Dyktuj notatkę: Roszczenie");
    await press("Porzuć");
    expect(screen.queryByRole("region")).toBeNull();
    expect(fetch.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});
it("pasek czeka na uporządkowany tekst i dopiero wtedy mówi, że notatka jest gotowa", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
        microphone();
        says("no więc beton");
        tidy = "PENDING";
        await open();
        await click("Dyktuj notatkę: Roszczenie");
        await press("Gotowe");
        expect(dock().getByText("Zapisane. Porządkuję zapis…")).toBeVisible();
        notes = notes.map(item => item.id === 9 ? { ...item, body: "Beton.", tidyState: "TIDIED" } : item);
        await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
        expect(dock().getByText("✓ Notatka gotowa")).toBeVisible();
        expect(dock().getByText("Beton.")).toBeVisible();
        await act(async () => { await vi.advanceTimersByTimeAsync(15_100); });
        expect(screen.queryByRole("region")).toBeNull();
    } finally { vi.useRealTimers(); }
});
it("niepewny zapis ponawia z tym samym requestId, a tekst da się odłożyć do pola", async () => {
    microphone();
    answer = (path, method) => { if (path.endsWith("/transcription")) return Response.json({ text: "ważne" }); if (method === "POST") throw new TypeError("sieć"); return undefined; };
    await open();
    await click("Dyktuj notatkę: Cały projekt");
    await press("Gotowe");
    expect(dock().queryByRole("combobox")).toBeNull();
    await press("Ponów zapis");
    const [first, second] = sent("POST");
    expect(second).toEqual(first);
    await press("Zostaw w polu notatki");
    expect(field()).toHaveValue("ważne");
});
it("wyjście z ekranu w trakcie mówienia kończy nagranie, a tekst czeka w polu", async () => {
    const { track } = microphone();
    says("urwane");
    await open();
    await click("Dyktuj notatkę: Cały projekt");
    await act(async () => { cleanup(); });
    expect(track.stop).toHaveBeenCalled();
    expect(sent("POST")).toHaveLength(0);
    await open();
    expect(field()).toHaveValue("urwane");
});
it("bez dyktowania na serwerze nie pokazuje mikrofonu, a przy 403 nie pokazuje notatek", async () => {
    await open();
    expect(screen.queryByRole("button", { name: /Dyktuj/ })).toBeNull();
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
it("zgoda na mikrofon po wyjściu z ekranu nie zaczyna nagrania", async () => {
    let allow!: () => void;
    const { track, record } = microphone(new Promise(resolve => { allow = resolve; }));
    await open();
    await click("Dyktuj notatkę: Roszczenie");
    expect(dock().getByText("Włączam mikrofon…")).toBeVisible();
    cleanup();
    await act(async () => { allow(); });
    expect(track.stop).toHaveBeenCalledOnce();
    expect(record).not.toHaveBeenCalled();
});
