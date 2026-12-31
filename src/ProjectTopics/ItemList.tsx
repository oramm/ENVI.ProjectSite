import React, { startTransition, useEffect, useRef, useState } from "react";
import { Dropdown } from "../View/ui";
import { fetchSyncStatus, MailboxSyncStatus } from "../Correspondence/correspondenceApi";
import { dispatchError } from "../Correspondence/dispatchApi";
import { Criteria, FeedRow, fetchFeed, LetterRow, RowTopic } from "../Correspondence/feed";
import { projectOf } from "../Correspondence/FeedContext";
import { FeedActions, FeedItem } from "../Correspondence/FeedItem";
import { RowPreview, SendNotice, SendProblem } from "../Correspondence/FeedPanel";
import { FeedResults } from "../Correspondence/FeedResults";
import { hideMail, mailStarts } from "../Correspondence/mailStarts";
import { useMailAccess } from "../Correspondence/MailAccess";
import { PanelFrame } from "../Correspondence/PanelFrame";
import { useFeed } from "../Correspondence/useFeed";
import { contractName } from "./boardText";
import { Board, topicsApi } from "./topicsApi";
import { button, link, muted } from "./ui";
import { useRead } from "./useBoard";

const REASONS: Record<RowTopic["by"], string> = {
    DIRECT: "", LETTER: "dotyczy pisma tego tematu", THREAD: "ta sama rozmowa mailowa", REPLY: "odpowiedź na pismo tego tematu", CASE: "ta sama sprawa rejestrowa w PS",
};

/** Wszystko, co pozycja listy umie na tym ekranie. */
export type Items = {
    actions: FeedActions;
    /** Czynność z menu wiersza, którą panel ma od razu otworzyć; `turn` ponawia ją w otwartym już mailu. */
    asked?: { key: string; turn: number; assignCase?: boolean; privacy?: boolean };
    assign: (row: FeedRow, topicId: number, assigned: boolean) => void;
    openTopic: (id: number) => void;
    board?: Board;
    /** Rośnie po każdej zmianie, żeby otwarte listy wczytały się ponownie. */
    revision: number;
    refresh: () => void;
};

export function useItems({ board, open, place, openDispatch, onOpen, onGone, onChanged, openTopic }: {
    board?: Board; open: boolean; openDispatch: FeedActions["openDispatch"]; onOpen: (row: FeedRow) => void; onGone: () => void; onChanged: () => void; openTopic: (id: number) => void;
    /** Adres ekranu: szkic gotowy po przejściu gdzie indziej nie otwiera się sam. */
    place: string;
}) {
    const mail = typeof useMailAccess().access === "number";
    const placeNow = useRef(place);
    placeNow.current = place;
    const [boxes, setBoxes] = useState<MailboxSyncStatus[]>();
    const [message, setMessage] = useState<{ text: string; failed?: boolean }>();
    const [notice, setNotice] = useState<{ row: LetterRow; problem: SendProblem }>();
    const [revision, setRevision] = useState(0);
    const [asked, setAsked] = useState<Items["asked"]>();
    const running = useRef(false);
    useEffect(() => {
        if (!mail || !open || boxes) return;
        fetchSyncStatus().then(result => setBoxes(result.mailboxes)).catch(() => { /* Bez stanu skrzynek nie ma tylko odpowiadania z PS. */ });
    }, [mail, open]);

    /** Jedna czynność naraz; błąd zostaje nad treścią panelu. */
    async function run(work: () => Promise<unknown>) {
        if (running.current) return;
        running.current = true;
        setMessage(undefined);
        try { await work(); } catch (e) { setMessage({ text: dispatchError(e), failed: true }); }
        finally { running.current = false; }
    }
    function changed(text?: string) {
        setMessage(text ? { text } : undefined);
        setRevision(n => n + 1);
        onChanged();
    }
    const actions: FeedActions = {
        mail, readOnly: false, openDispatch,
        ...mailStarts({
            boxes, openDispatch,
            start: (row, create) => void run(async () => {
                const draft = await create();
                if (!draft) return;
                if (placeNow.current === place) openDispatch(draft.id, row);
                else changed("Szkic maila jest gotowy. Znajdziesz go na ekranie „Pisma”, w „Robocze”.");
            }),
            problem: (row, problem) => { setNotice({ row, problem }); onOpen(row); },
        }),
        select: (row, assignCase, privacy) => {
            if (row.kind === "dispatch" && !row.dispatch.deletedAt) return openDispatch(row.id, row);
            setNotice(undefined);
            setMessage(undefined);
            setAsked(last => assignCase || privacy ? { key: row.key, turn: (last?.turn ?? 0) + 1, assignCase, privacy } : undefined);
            onOpen(row);
        },
        setHidden: (row, hidden) => void run(async () => changed(await hideMail(row.id, hidden))),
        changed,
        removed: (_, text) => { onGone(); changed(text); },
    };
    const items: Items = {
        actions, asked, openTopic, board, revision, refresh: () => setRevision(n => n + 1),
        assign: (row, topicId, assigned) => void run(async () => {
            await topicsApi.setItem(topicId, { kind: row.kind as "letter" | "mail", id: row.id, assigned });
            const title = board?.topics.find(topic => topic.id === topicId)?.title ?? row.topics?.find(topic => topic.id === topicId)?.title;
            changed(`${assigned ? "Przypisano do tematu" : "Odpięto od tematu"}${title ? ` „${title}”` : ""}.`);
        }),
    };
    return { items, message, clearMessage: () => setMessage(undefined), notice, clearNotice: () => setNotice(undefined) };
}

/** Wybór tematu jednym kliknięciem. Zwykłe pole wyboru zapisywałoby przy każdym ruchu strzałką. */
function AssignMenu({ row, items: { board, assign } }: { row: FeedRow; items: Items }) {
    const taken = new Set(row.topics?.filter(topic => topic.by === "DIRECT").map(topic => topic.id));
    const project = projectOf(row);
    const groups = board?.contracts.filter(contract => !project || contract.projectOurId === project).map(contract => ({ contract, topics: board.topics.filter(topic => topic.contractId === contract.id && !taken.has(topic.id)) })).filter(group => group.topics.length) ?? [];
    if (row.kind === "dispatch" || !groups.length) return null;
    return <Dropdown className="feed-actions tw-inline-flex">
        <Dropdown.Toggle as="button" type="button" className={link + " ui-caret tw-text-ps-sm"}>Przypisz do tematu</Dropdown.Toggle>
        <Dropdown.Menu className="feed-menu tw-max-h-[50vh] tw-w-[min(360px,calc(100vw-24px))] tw-overflow-y-auto" popperConfig={{ strategy: "fixed" }}>
            {groups.map(({ contract, topics }) => <React.Fragment key={contract.id}><Dropdown.Header className="tw-whitespace-normal">{contractName(contract)}</Dropdown.Header>
                {topics.map(topic => <Dropdown.Item key={topic.id} as="button" type="button" className="tw-whitespace-normal" onClick={() => assign(row, topic.id, true)}>{topic.title}</Dropdown.Item>)}</React.Fragment>)}
        </Dropdown.Menu>
    </Dropdown>;
}

/** W jakich tematach jest pozycja i dlaczego. `here`: temat, z którego patrzymy. */
function RowTopics({ row, here, items }: { row: FeedRow; here?: number; items: Items }) {
    const mine = row.topics?.find(topic => topic.id === here);
    const others = row.topics?.filter(topic => topic.id !== here) ?? [];
    // Pismo przypisane wprost gdzie indziej prowadzi tamten temat, a tu jest tylko widoczne.
    const led = !!mine && mine.by !== "DIRECT" && others.some(topic => topic.by === "DIRECT" && !topic.closed);
    const release = (topic: RowTopic) => topic.by === "DIRECT" && row.kind !== "dispatch" && <button type="button" className={link + " tw-text-ps-sm"} aria-label={`Odepnij od tematu ${topic.title}`} onClick={() => items.assign(row, topic.id, false)}>Odepnij</button>;
    return <div className={"tw-flex tw-flex-wrap tw-items-baseline tw-gap-x-ps-10 tw-gap-y-ps-2 " + muted}>
        {mine && REASONS[mine.by] && <span>{REASONS[mine.by]}</span>}
        {mine && release(mine)}
        {others.map(topic => <span key={topic.id}>{!here ? "Temat na tablicy" : led && topic.by === "DIRECT" && !topic.closed ? "Prowadzone w innym temacie" : "Także w temacie"}:{" "}
            <button type="button" className={link + " tw-text-ps-sm"} onClick={() => items.openTopic(topic.id)}>{topic.title}</button>{topic.closed && " (zamknięta)"} {!here && release(topic)}</span>)}
        {row.topics && !row.topics.length && <span className="feed-nocase">Bez tematu na tablicy</span>}
        {!mine && <AssignMenu row={row} items={items} />}
    </div>;
}

const FIRST_ROWS = 8;

export function ItemList({ criteria, here, items, empty }: { criteria: Criteria; here?: number; items: Items; empty: string }) {
    const feed = useFeed(criteria);
    const root = useRef<HTMLDivElement>(null);
    // Pierwszy ekran listy rysuje się razem z panelem, dalsze wiersze zaraz po nim.
    const [all, setAll] = useState(false);
    useEffect(() => startTransition(() => setAll(true)), []);
    const { revision } = items;
    const seen = useRef(revision);
    useEffect(() => {
        if (seen.current !== revision) feed.reload();
        seen.current = revision;
    }, [revision]);
    // Przypisany wiersz znika z listy „Bez tematu”, więc fokus przechodzi na jej początek.
    const focused = useRef<Element>();
    useEffect(() => {
        if (!focused.current || focused.current.isConnected || document.activeElement !== document.body || root.current?.closest("[inert]")) return;
        focused.current = undefined;
        root.current?.focus({ preventScroll: true });
    }, [feed.rows]);
    return <div ref={root} tabIndex={-1} className="feed-embedded" onFocus={event => { if (event.target !== root.current) focused.current = event.target; }}>
        <FeedResults source={feed}>{row => (all || feed.rows.indexOf(row) < FIRST_ROWS) && <FeedItem key={row.key} row={row} selected={false} actions={items.actions} place={<RowTopics row={row} here={here} items={items} />} />}</FeedResults>
        {!feed.busy && !feed.error && !feed.outdated && !feed.rows.length && <p className="feed-message">{empty}</p>}
    </div>;
}

export const SHOW = [["", "ALL", "Wszystkie"], ["w-sprawach", "ANY", "W tematach"], ["bez-sprawy", "NONE", "Bez tematu"]] as const;

/** Pełny rejestr pism i maili jednej umowy, bez ograniczenia dat. */
export function ContractItems({ contractId, name, show, onShow, items, onClose }: { contractId: number; name?: string; show: string; onShow: (key: string) => void; items: Items; onClose: () => void }) {
    const [text, setText] = useState("");
    const [searchText, setSearch] = useState("");
    const topics = SHOW.find(([key]) => key === show)?.[1] ?? "ALL";
    return <PanelFrame title="Pisma i maile" context={name} onClose={onClose}>
        <div className="tw-grid tw-gap-ps-10 tw-pb-ps-12">
            <div><div className="feed-segments" role="group" aria-label="Zakres">{SHOW.map(([key, value, label]) => <button key={key} type="button" aria-pressed={value === topics} onClick={() => onShow(key)}>{label}</button>)}</div></div>
            <form role="search" className="tw-flex tw-gap-ps-8" onSubmit={event => { event.preventDefault(); setSearch(text.trim()); }}>
                <input type="search" className="ui-form-control" aria-label="Szukaj w pismach i mailach umowy" placeholder="Szukaj w tej umowie" value={text}
                    onChange={event => { setText(event.target.value); if (!event.target.value) setSearch(""); }} />
                <button type="submit" className={button.outline + " tw-shrink-0 tw-whitespace-nowrap"}>Szukaj</button></form>
        </div>
        <ItemList criteria={{ contractId, topics, searchText: searchText || undefined }} items={items}
            empty={searchText ? `Brak pism i maili dla „${searchText}”.` : topics === "ANY" ? "Żadne pismo ani mail tej umowy nie jest w temacie." : topics === "NONE" ? "Wszystkie pisma i maile tej umowy są w tematach." : "Ta umowa nie ma pism ani maili."} />
    </PanelFrame>;
}

/** Pozycja z adresu, także gdy nie widać jej na żadnej otwartej liście. */
async function findRow(key: string, signal: AbortSignal): Promise<FeedRow> {
    const [kind, id] = key.split(":");
    let cursor;
    do {
        const page = await fetchFeed({ related: { kind: kind as FeedRow["kind"], id: Number(id), mode: "DIRECT" }, topics: "ALL", cursor }, signal);
        const row = page.rows.find(item => item.key === key);
        if (row) return row;
        cursor = page.nextCursor ?? undefined;
    } while (cursor);
    throw Object.assign(new Error("Nie ma takiej pozycji."), { status: 404 });
}

export function ItemPreview({ itemKey, known, notice, items, onRow, onNoticeClose, onClose }: {
    itemKey: string; known?: FeedRow; notice?: { row: LetterRow; problem: SendProblem }; items: Items; onRow: (row: FeedRow) => void; onNoticeClose: () => void; onClose: () => void;
}) {
    const { data, error, reload } = useRead(itemKey, signal => findRow(itemKey, signal));
    const { revision } = items;
    const seen = useRef(revision);
    useEffect(() => { if (seen.current !== revision) reload(); seen.current = revision; }, [revision]);
    useEffect(() => { if (data) onRow(data); }, [data]);
    const row = data ?? known;
    if (!row) return <PanelFrame title="Pismo lub mail" onClose={onClose}>{!error ? <p role="status">Wczytuję…</p>
        : error.status === 404 || error.status === 400 ? <p role="alert">Nie ma takiej pozycji albo nie masz do niej dostępu.</p>
        : <p role="alert">Nie udało się wczytać pozycji. <button type="button" className={link} onClick={reload}>Ponów</button></p>}</PanelFrame>;
    if (notice?.row.key === itemKey) return <SendNotice row={notice.row} problem={notice.problem} actions={items.actions} onClose={onNoticeClose} />;
    const asked = items.asked?.key === itemKey ? items.asked : undefined;
    return <>
        {row.topics && <div className="feed-topics"><RowTopics row={row} items={items} /></div>}
        <RowPreview key={itemKey + ":" + (asked?.turn ?? "")} assignCase={asked?.assignCase} privacy={asked?.privacy} row={row} actions={items.actions} onClose={onClose} />
    </>;
}
