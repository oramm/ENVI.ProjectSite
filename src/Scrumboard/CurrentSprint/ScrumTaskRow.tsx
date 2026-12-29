import React, { useEffect, useState } from "react";
import { Task } from "../../../Typings/bussinesTypes";
import InlineEstimateInput from "./InlineEstimateInput";
import InlineStatusDropdown from "./InlineStatusDropdown";
import InlineWeekHoursEditor from "./InlineWeekHoursEditor";

interface Props {
    task: Task;
    /** Wiersz zaznaczony w tabeli — pokazuje pełną nazwę (zawijaną) i uwagi zadania. */
    isActive?: boolean;
    onChanged?: (patch: Partial<Task>) => void;
}

const toYmd = (d: Task["deadline"]) => (d ? String(d).slice(0, 10) : "");

/**
 * Wiersz zadania: nazwa | termin | status | właściciel | szac. czas | czas rzeczywisty.
 * Inline-edytowalne: status, szac. czas, godziny PO-PT. Termin i właściciel — tylko podgląd.
 * Mutuje obiekt task (współdzielony z drzewem) + lokalny stan, by zmiana była widoczna od razu.
 * Po zaznaczeniu wiersza (isActive) nazwa przestaje być ucinana, a pod nią pojawiają się uwagi.
 */
export default function ScrumTaskRow({ task, isActive = false, onChanged }: Props) {
    const [, forceRender] = useState(0);

    useEffect(() => {
        forceRender((n) => n + 1);
    }, [task.id]);

    function applyChange(patch: Partial<Task>) {
        Object.assign(task, patch);
        forceRender((n) => n + 1);
        onChanged?.(patch);
    }

    return (
        <div className="scrum-task-row">
            <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-x-4 tw-gap-y-1 md:tw-flex-nowrap">
                <span className={`scrum-task-name tw-grow tw-basis-full md:tw-basis-auto ${isActive ? "[overflow-wrap:anywhere]" : "tw-truncate"}`}>
                    {task.name}
                </span>
                <div className="scrum-task-field tw-text-ps-text-secondary tw-text-ps-sm">{toYmd(task.deadline)}</div>
                <div className="scrum-task-field">
                    <InlineStatusDropdown task={task} onSaved={(status) => applyChange({ status })} />
                </div>
                <div className="scrum-task-field tw-text-ps-text-secondary tw-text-ps-sm tw-truncate scrum-task-owner">
                    {task._owner ? `${task._owner.name} ${task._owner.surname}` : "—"}
                </div>
                <div className="scrum-task-field">
                    <span className="tw-text-ps-text-secondary tw-text-ps-sm tw-mr-1">szac.:</span>
                    <InlineEstimateInput
                        task={task}
                        onSaved={({ estimatedHours }) => applyChange({ estimatedHours })}
                    />
                </div>
                <div className="scrum-task-field">
                    <span className="tw-text-ps-text-secondary tw-text-ps-sm tw-mr-1">rzecz.:</span>
                    <InlineWeekHoursEditor
                        task={task}
                        onSaved={(hours) =>
                            applyChange({
                                hoursMon: hours.hoursMon,
                                hoursTue: hours.hoursTue,
                                hoursWed: hours.hoursWed,
                                hoursThu: hours.hoursThu,
                                hoursFri: hours.hoursFri,
                            })
                        }
                    />
                </div>
            </div>
            {isActive && task.description && (
                <div className="scrum-task-description tw-text-ps-text-secondary tw-text-ps-sm [overflow-wrap:anywhere]">{task.description}</div>
            )}
        </div>
    );
}
