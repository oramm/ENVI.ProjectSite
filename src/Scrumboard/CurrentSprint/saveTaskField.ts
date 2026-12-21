import type { Task } from "../../../Typings/bussinesTypes";

const writes = new Map<string, Promise<void>>();

export async function saveTaskField<T>(
    id: number,
    field: "estimate" | "week" | "status",
    request: () => Promise<T>,
    apply: (result: T) => void,
) {
    const key = `${id}:${field}`;
    const previous = writes.get(key);
    // Czekamy na cały PUT z ponowieniami. Błąd zgłasza jego edytor, kolejny zapis nadal ma ruszyć.
    const current = (previous ? previous.then(request, request) : request()).then(apply);
    writes.set(key, current);
    try {
        await current;
    } finally {
        if (writes.get(key) === current) writes.delete(key);
    }
}

// Subskrybuje całe drzewo, także gdy filtr ukrył jeden z wierszy zadania.
type TaskChange = (id: number, patch: Partial<Task>) => void;
const views = new Set<TaskChange>();

export function subscribeTaskChanges(update: TaskChange) {
    views.add(update);
    return () => { views.delete(update); };
}

export function publishTaskChange(id: number, patch: Partial<Task>) {
    for (const update of [...views]) update(id, patch);
}
