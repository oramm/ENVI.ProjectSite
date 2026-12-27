import { useEffect, useRef, useState } from "react";
import { Criteria, FeedPage, FeedRow, fetchFeed } from "./feed";
import { savedFilters, toCriteria, View } from "./FeedTools";
import { KeptPage, useMailAccess } from "./MailAccess";

const KEPT_LISTS = 30;
function keep(kept: Map<string, KeptPage | undefined> | undefined, key: string, page: FeedPage) {
    if (!kept) return;
    kept.delete(key);
    kept.set(key, { key, rows: page.rows, page });
    if (kept.size > KEPT_LISTS) kept.delete(kept.keys().next().value!);
}

/** Wczytuje listy ekranu „Pisma”, zanim osoba go otworzy: po kolei, żeby nie zajmować serwera. */
export function WarmLists() {
    const { access, kept } = useMailAccess();
    const ready = typeof access === "number";
    useEffect(() => {
        if (!ready || !kept) return;
        const controller = new AbortController();
        void (async () => {
            for (const view of ["QUEUE", "ALL", "IN", "OUT", "DRAFTS"] as View[]) {
                const criteria = toCriteria(savedFilters(), view);
                const key = JSON.stringify(criteria);
                if (kept.has(key)) continue;
                const page = await fetchFeed(criteria, controller.signal);
                // Ekran mógł w tym czasie wczytać nowszą.
                if (!kept.get(key)) keep(kept, key, page);
            }
        })().catch(() => { /* Bez zapasu ekran wczyta listę sam i sam pokaże błąd. */ });
        return () => controller.abort();
    }, [ready, kept]);
    return null;
}

/** Strony wspólnej listy dla podanych kryteriów. Odświeżenie wczytuje ponownie tyle stron, ile było widać. */
export function useFeed(criteria?: Criteria) {
    const { revision, beginRead, kept } = useMailAccess();
    const key = criteria && JSON.stringify(criteria);
    const [result, setResult] = useState<{ key?: string; rows: FeedRow[]; page?: FeedPage }>(() => key && kept?.get(key) || { rows: [] });
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState(false);
    const [turn, setTurn] = useState(0);
    const pages = useRef(1);
    const shownKey = useRef<string>();
    const reading = useRef<AbortController>();

    async function read(count: number, first?: FeedPage) {
        const controller = new AbortController();
        reading.current?.abort();
        reading.current = controller;
        const { signal } = controller;
        const { report, stale } = beginRead();
        setBusy(true);
        setError(false);
        try {
            let page = first;
            let next = first?.nextCursor;
            const rows = new Map(first ? result.rows.map(row => [row.key, row]) : []);
            for (let left = count; left > 0 && (!page || next); left--) {
                const part: FeedPage = await fetchFeed({ ...criteria, cursor: next ?? undefined }, signal);
                if (signal.aborted) return;
                if (!next) keep(kept, key!, part);
                part.rows.forEach(row => rows.set(row.key, row));
                // Liczniki całości przychodzą z pierwszą stroną.
                page = { ...part, attentionCount: page?.attentionCount ?? part.attentionCount, relatedCounts: part.relatedCounts ?? page?.relatedCounts };
                next = part.nextCursor;
            }
            pages.current = first ? pages.current + count : pages.current;
            report(page!.myDraftCount, page!.draftCount);
            setResult({ key, rows: [...rows.values()], page });
            setBusy(false);
        } catch {
            if (signal.aborted) return;
            // Nowszy odczyt licznika nie zawiera wierszy, więc czytamy jeszcze raz.
            if (stale()) { setTurn(n => n + 1); return; }
            setError(true);
            setBusy(false);
        }
    }

    useEffect(() => {
        if (!key) return;
        if (shownKey.current !== key) {
            pages.current = 1;
            const last = kept?.get(key);
            if (last) setResult(last);
            else kept?.set(key, undefined);
        }
        shownKey.current = key;
        void read(pages.current);
        return () => reading.current?.abort();
    }, [key, revision, turn, beginRead]);

    return {
        rows: result.rows, page: result.page, busy, error,
        /** Widoczne wiersze pochodzą z poprzednich kryteriów. */
        outdated: result.key !== key,
        reload: () => setTurn(n => n + 1),
        /** Zdejmuje wiersz od razu, nie czekając na ponowny odczyt. */
        drop: (rowKey: string) => setResult(now => ({ ...now, rows: now.rows.filter(row => row.key !== rowKey), page: now.page && { ...now.page,
            total: now.page.total - 1, attentionCount: now.page.attentionCount && now.page.attentionCount - 1 } })),
        /** Bez liczby dokłada jedną stronę, z `Infinity` całą resztę. */
        more: (count = 1) => { if (!busy && result.page?.nextCursor && result.key === key) void read(count, result.page); },
    };
}
