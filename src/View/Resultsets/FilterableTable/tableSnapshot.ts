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

// Jeden odczyt przy montowaniu. Przy zapisie innego zakresu zachowaj poprzedni
// wpis, także gdy starsza wersja zapisała tylko jeden zakres pod tym samym kluczem.
export function snapshotStore<T extends RepositoryDataItem>(name: string, scope?: string, acceptLegacy = true) {
    let raw: string | null = null;
    try {
        raw = sessionStorage.getItem(name);
    } catch { /* Przeglądarka może blokować dostęp. */ }
    let saved = parse(raw);
    const initial = readSnapshot<T>(saved, scope, acceptLegacy);

    function write(next: FilterableTableSnapShot<T>) {
        if (!acceptLegacy) {
            const latest = sessionStorage.getItem(name);
            if (latest !== raw) saved = parse(latest);
        }
        const others = saved.version === 2 && isRecord(saved.others) ? { ...saved.others } : {};
        const { version, others: previous, ...last } = saved;
        if (typeof last.scope === "string" && last.scope !== scope) others[last.scope] = last;
        if (scope) delete others[scope];
        const value = Object.keys(others).length ? { ...next, version: 2, others } : { ...next };
        const serialized = JSON.stringify(value);
        sessionStorage.setItem(name, serialized);
        raw = serialized;
        saved = value;
    }
    return { initial, write };
}

function readSnapshot<T extends RepositoryDataItem>(
    latest: Record<string, unknown>, scope?: string, acceptLegacy = true
): FilterableTableSnapShot<T> {
    const empty = { criteria: {} };
    const saved = scope && latest.version === 2 && isRecord(latest.others) && scope in latest.others
        ? latest.others[scope] : latest;
    if (!isRecord(saved) || !isRecord(saved.criteria)) return empty;
    // Zachowaj pola formularza. Panel nakłada na nie bieżące kryteria stałe.
    if (saved.scope !== scope && !(acceptLegacy && saved.scope === undefined)) return { criteria: saved.criteria };
    if (saved.storedObjects !== undefined && (!Array.isArray(saved.storedObjects) ||
        !saved.storedObjects.every(item => isRecord(item) && typeof item.id === "number"))) return empty;
    if (saved.activeRowId !== undefined && typeof saved.activeRowId !== "number") return empty;
    if (saved.activeRowSectionId !== undefined && typeof saved.activeRowSectionId !== "string") return empty;
    const { version, others, ...entry } = saved;
    return entry as FilterableTableSnapShot<T>;
}
