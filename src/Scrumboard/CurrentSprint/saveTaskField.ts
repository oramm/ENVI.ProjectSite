// Jedno zadanie może mieć kilka wierszy. Każdy edytor zapisuje niezależny zestaw pól.
const writes = new Map<string, { sent: number; confirmed: number; pending: number }>();

export async function saveTaskField<T>(
    id: number,
    field: "estimate" | "week" | "status",
    request: Promise<T>,
    apply: (result: T) => void,
) {
    const key = `${id}:${field}`;
    const group = writes.get(key) ?? { sent: 0, confirmed: 0, pending: 0 };
    writes.set(key, group);
    const order = ++group.sent;
    ++group.pending;
    try {
        const result = await request;
        // Nie gubimy udanego zapisu, gdy następny PUT zakończył się błędem.
        if (order > group.confirmed) {
            group.confirmed = order;
            apply(result);
        }
    } finally {
        if (--group.pending === 0) writes.delete(key);
    }
}
