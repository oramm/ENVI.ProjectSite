import React from "react";
import { Task } from "../../../Typings/bussinesTypes";
import InlineEstimateInput from "./InlineEstimateInput";
import InlineStatusDropdown from "./InlineStatusDropdown";
import InlineWeekHoursEditor from "./InlineWeekHoursEditor";

interface Props {
    task: Task;
    /** Wiersz zaznaczony w tabeli — pokazuje pełną nazwę (zawijaną) i uwagi zadania. */
    isActive?: boolean;
    onChanged: () => void;
}

const toYmd = (d: Task["deadline"]) => (d ? String(d).slice(0, 10) : "");

/**
 * Wiersz zadania: nazwa | termin | status | właściciel | szac. czas | czas rzeczywisty.
 * Inline-edytowalne: status, szac. czas, godziny PO-PT. Termin i właściciel — tylko podgląd.
 * Po zaznaczeniu wiersza (isActive) nazwa przestaje być ucinana, a pod nią pojawiają się uwagi.
 */
export default function ScrumTaskRow({ task, isActive = false, onChanged }: Props) {
    return (
        <div className="scrum-task-row">
            <div className="d-flex align-items-center gap-3">
                <span className={`scrum-task-name flex-grow-1 ${isActive ? "text-break" : "text-truncate"}`}>
                    {task.name}
                </span>
                <div className="scrum-task-field text-secondary small">{toYmd(task.deadline)}</div>
                <div className="scrum-task-field">
                    <InlineStatusDropdown task={task} onSaved={onChanged} />
                </div>
                <div className="scrum-task-field text-secondary small text-truncate scrum-task-owner">
                    {task._owner ? `${task._owner.name} ${task._owner.surname}` : "—"}
                </div>
                <div className="scrum-task-field">
                    <span className="text-muted small me-1">szac.:</span>
                    <InlineEstimateInput
                        task={task}
                        onSaved={onChanged}
                    />
                </div>
                <div className="scrum-task-field">
                    <span className="text-muted small me-1">rzecz.:</span>
                    <InlineWeekHoursEditor
                        task={task}
                        onSaved={onChanged}
                    />
                </div>
            </div>
            {isActive && task.description && (
                <div className="scrum-task-description text-secondary small text-break">{task.description}</div>
            )}
        </div>
    );
}
