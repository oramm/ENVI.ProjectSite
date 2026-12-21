import React, { useState } from "react";
import { Task } from "../../../Typings/bussinesTypes";
import ScrumboardApi from "../ScrumboardApi";
import { saveTaskField } from "./saveTaskField";

interface Props {
    task: Task;
    onSaved: (hours: { estimatedHours: number | null }) => void;
}

/** Inline-edycja szacowanej liczby godzin. Klik → input; Enter/blur → zapis. */
export default function InlineEstimateInput({ task, onSaved }: Props) {
    const [draft, setDraft] = useState<{ initial: number | null; value: string }>();
    const [saving, setSaving] = useState(false);

    async function save() {
        if (!draft) return;
        setDraft(undefined);
        const { initial, value } = draft;
        const parsed = value.trim() === "" ? null : Number(value);
        if (parsed != null && (Number.isNaN(parsed) || parsed < 0)) return;
        if (parsed === initial || parsed === (task.estimatedHours ?? null)) return;
        try {
            setSaving(true);
            await saveTaskField(task.id, "estimate", () => ScrumboardApi.updateTaskHours(task.id, { estimatedHours: parsed }),
                result => onSaved({ estimatedHours: result.estimatedHours }));
        } catch (err) {
            console.error("Błąd zapisu szac. czasu:", err);
        } finally {
            setSaving(false);
        }
    }

    if (!draft) {
        return (
            <span
                className="scrum-inline-value"
                title="Kliknij, aby edytować szac. czas"
                onClick={(e) => {
                    e.stopPropagation();
                    const initial = task.estimatedHours ?? null;
                    setDraft({ initial, value: initial == null ? "" : String(initial) });
                }}
            >
                {task.estimatedHours != null ? `${task.estimatedHours} h` : "—"}
                {saving && " …"}
            </span>
        );
    }

    return (
        <input
            type="number"
            min={0}
            step={0.25}
            autoFocus
            className="form-control form-control-sm scrum-inline-input"
            value={draft.value}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setDraft({ ...draft, value: e.target.value })}
            onBlur={save}
            onKeyDown={(e) => {
                if (e.key === "Enter") save();
                if (e.key === "Escape") setDraft(undefined);
            }}
        />
    );
}
