import type { RepositoryDataItem } from "../../../../Typings/bussinesTypes";
import type { FilterableTableProps, FilterableTableSnapShot } from "./FilterableTableTypes";

export function dataScope<T extends RepositoryDataItem>({ repository, fixedCriteria, snapshotScope }: FilterableTableProps<T>) {
    return JSON.stringify([repository.name, repository.actionRoutes?.getRoute, snapshotScope, fixedCriteria ?? {}],
        (_, value) => value && typeof value === "object" && !Array.isArray(value)
            ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
            : value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

export function readSnapshot<T extends RepositoryDataItem>(
    name: string, scope?: string, acceptLegacy = true
): FilterableTableSnapShot<T> {
    const empty = { criteria: {} };
    try {
        const raw = sessionStorage.getItem(name);
        if (!raw) return empty;
        const saved = JSON.parse(raw);
        if (!isRecord(saved) || !isRecord(saved.criteria)) return empty;
        // Zachowaj pola formularza. Panel nakłada na nie bieżące kryteria stałe.
        if (saved.scope !== scope && !(acceptLegacy && saved.scope === undefined)) return { criteria: saved.criteria };
        if (saved.storedObjects !== undefined && (!Array.isArray(saved.storedObjects) ||
            !saved.storedObjects.every(item => isRecord(item) && typeof item.id === "number"))) return empty;
        if (saved.activeRowId !== undefined && typeof saved.activeRowId !== "number") return empty;
        if (saved.activeRowSectionId !== undefined && typeof saved.activeRowSectionId !== "string") return empty;
        return saved as FilterableTableSnapShot<T>;
    } catch {
        return empty;
    }
}
