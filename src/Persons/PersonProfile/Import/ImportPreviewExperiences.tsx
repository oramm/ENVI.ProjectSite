import React from "react";
import { Form, Table } from "../../../View/ui";
import { AiProfileExperience } from "../../../../Typings/bussinesTypes";
import ToolsDate from "../../../React/Tools/ToolsDate";

interface Props {
    items: AiProfileExperience[];
    selectedIds: Set<number>;
    onToggle: (id: number) => void;
}

export default function ImportPreviewExperiences({ items, selectedIds, onToggle }: Props) {
    if (items.length === 0) return null;
    return (
        <div className="tw-mb-4">
            <h6>Doswiadczenie ({items.length})</h6>
            <Table size="sm" bordered hover>
                <thead>
                    <tr>
                        <th className="tw-w-[30px]"></th>
                        <th>Organizacja</th>
                        <th>Stanowisko</th>
                        <th>Od</th>
                        <th>Do</th>
                    </tr>
                </thead>
                <tbody>
                    {items.map((item) => (
                        <tr key={item._tempId}>
                            <td className="tw-text-center">
                                <Form.Check
                                    checked={selectedIds.has(item._tempId)}
                                    onChange={() => onToggle(item._tempId)}
                                />
                            </td>
                            <td>{item.organizationName || "-"}</td>
                            <td>{item.positionName || "-"}</td>
                            <td>
                                {item.dateFrom
                                    ? ToolsDate.dateISOToDMY(item.dateFrom)
                                    : <span className="tw-text-ps-warning-fg tw-text-ps-sm" title="Brak daty – wpis zostanie zaimportowany bez daty">⚠ brak</span>}
                            </td>
                            <td>
                                {item.isCurrent
                                    ? "aktualnie"
                                    : item.dateTo
                                      ? ToolsDate.dateISOToDMY(item.dateTo)
                                      : "-"}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </Table>
        </div>
    );
}
