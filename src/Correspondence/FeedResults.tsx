import React from "react";
import { psButtonClass } from "../View/psAppearance";
import type { FeedRow } from "./feed";
import { plural } from "./feedText";
import type { useFeed } from "./useFeed";

/** shortcut: przy kilku tysiącach wierszy ekran zacina się na sekundy; więcej dopiero po rysowaniu samych widocznych wierszy. */
const LOAD_ALL_LIMIT = 1000;

/** Wczytane strony wspólnej listy: liczba, wiersze i doczytywanie. */
export function FeedResults({ source, timeline, children }: { source: ReturnType<typeof useFeed>; timeline?: boolean; children: (row: FeedRow) => React.ReactNode }) {
    const total = source.page?.total ?? source.rows.length;
    return <>
        {source.error && <p role="alert" className="feed-message">Nie udało się pobrać listy. Spróbuj ponownie. <button type="button" className={psButtonClass("outline-primary")} onClick={source.reload}>Ponów</button></p>}
        <div className="feed-count" role="status">{source.busy && !source.rows.length ? "Ładuję…" : source.outdated ? "Szukam…" : timeline
            ? `${plural(total, "pozycja", "pozycje", "pozycji")} · od najstarszej · bez ograniczenia dat`
            : `Znaleziono ${plural(total, "pozycję", "pozycje", "pozycji")}${source.rows.length < total ? `, widać ${source.rows.length}` : ""} · najnowsze na górze`}</div>
        <ul className={"feed-list" + (source.outdated ? " outdated" : "")} aria-busy={source.busy}>{source.rows.map(children)}</ul>
        {source.page?.nextCursor && !source.outdated && <div className="feed-message feed-line">
            <button type="button" className={psButtonClass("outline-primary")} disabled={source.busy} onClick={() => source.more()}>
                {source.busy ? "Ładuję…" : timeline ? "Pokaż nowsze" : "Pokaż starsze"}</button>
            {total <= LOAD_ALL_LIMIT
                ? <button type="button" className={psButtonClass("outline-primary")} disabled={source.busy} onClick={() => source.more(Infinity)}>Wczytaj wszystkie ({total})</button>
                : <span className="feed-muted">Aby wczytać wszystkie naraz, zawęź wynik do {LOAD_ALL_LIMIT} pozycji.</span>}
        </div>}
    </>;
}
