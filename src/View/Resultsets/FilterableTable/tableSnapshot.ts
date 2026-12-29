import { useMemo } from "react";
import type { RepositoryDataItem } from "../../../../Typings/bussinesTypes";
import type { FilterableTableProps, FilterableTableSnapShot } from "./FilterableTableTypes";

type Scope<T extends RepositoryDataItem> = Pick<FilterableTableProps<T>, "repository" | "fixedCriteria" | "snapshotScope">;

export function useDataScope<T extends RepositoryDataItem>(
    { repository, fixedCriteria, snapshotScope }: Scope<T>, inherited?: string
) {
    const name = repository.name;
    const route = repository.actionRoutes?.getRoute;
    return useMemo(() => inherited ?? JSON.stringify([name, route, snapshotScope, fixedCriteria ?? {}],
        (_, value) => isRecord(value)
            ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
            : value), [inherited, name, route, snapshotScope, fixedCriteria]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

function parse(raw: string | null): Record<string, unknown> {
    try {
        const saved = raw && JSON.parse(raw);
        if (isRecord(saved)) return saved;
    } catch { /* Uszkodzony wpis zastąpi kolejny zapis. */ }
    return {};
}

export const STORAGE_WARNING = "Zbyt dużo wyników. Zawęź kryteria wyszukiwania.";

// Wybór wiersza nie zmienia wyników, więc nie składa całej listy od nowa (do ok. 25 ms przy 600 wierszach).
// Repozytorium podmienia rekordy w tej samej tablicy, więc zapamiętany tekst obowiązuje tylko dla tych samych rekordów.
const savedRows = new WeakMap<RepositoryDataItem[], { rows: RepositoryDataItem[]; json: string }>();

/** Czy lista ma dokładnie te rekordy, które trafiły do ostatniego zapisu. Nie zapisana jeszcze nigdy: nie. */
export function hasSavedRows(rows: RepositoryDataItem[]) {
    const saved = savedRows.get(rows)?.rows;
    return saved?.length === rows.length && saved.every((row, index) => row === rows[index]);
}

function serialize<T extends RepositoryDataItem>({ storedObjects, ...rest }: FilterableTableSnapShot<T>, sameRows: boolean) {
    const head = JSON.stringify(rest);
    if (!storedObjects) return head;
    let saved = sameRows && hasSavedRows(storedObjects) ? savedRows.get(storedObjects) : undefined;
    if (!saved) {
        saved = { rows: [...storedObjects], json: JSON.stringify(storedObjects) };
        savedRows.set(storedObjects, saved);
    }
    return `${head.slice(0, -1)},"storedObjects":${saved.json}}`;
}

// Jeden ostatni zakres pod historycznym kluczem. setItem zastępuje wpis atomowo.
export function writeSnapshot<T extends RepositoryDataItem>(
    name: string, next: FilterableTableSnapShot<T>, sameRows = false
): FilterableTableSnapShot<T> {
    try {
        sessionStorage.setItem(name, serialize(next, sameRows));
        return next;
    } catch (error) {
        if (!(error instanceof DOMException && error.name === "QuotaExceededError") || !next.storedObjects)
            throw error;
        const { storedObjects, ...compact } = next;
        sessionStorage.setItem(name, JSON.stringify(compact));
        return compact;
    }
}

export function loadSnapshot<T extends RepositoryDataItem>(name: string, scope?: string, acceptLegacy = true) {
    let raw: string | null = null;
    try {
        raw = sessionStorage.getItem(name);
    } catch { /* Przeglądarka może blokować dostęp. */ }
    return readSnapshot<T>(parse(raw), scope, acceptLegacy);
}

function readSnapshot<T extends RepositoryDataItem>(
    saved: Record<string, unknown>, scope?: string, acceptLegacy = true
): FilterableTableSnapShot<T> {
    const empty = { criteria: {} };
    if (!isRecord(saved.criteria)) return empty;
    // Zachowaj pola formularza. Panel nakłada na nie bieżące kryteria stałe.
    if (saved.scope !== scope && !(acceptLegacy && saved.scope === undefined)) return { criteria: saved.criteria };
    if (saved.storedObjects !== undefined && (!Array.isArray(saved.storedObjects) ||
        !saved.storedObjects.every(item => isRecord(item) && typeof item.id === "number"))) return empty;
    if (saved.activeRowId !== undefined && typeof saved.activeRowId !== "number" && typeof saved.activeRowId !== "string") return empty;
    if (saved.activeRowSectionId !== undefined && typeof saved.activeRowSectionId !== "string") return empty;
    const { criteria, storedObjects, activeRowId, activeRowSectionId } = saved;
    return { criteria, scope, storedObjects, activeRowId, activeRowSectionId } as FilterableTableSnapShot<T>;
}
