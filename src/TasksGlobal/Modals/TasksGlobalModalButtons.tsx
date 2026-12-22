import React from "react";
import { Task } from "../../../Typings/bussinesTypes";
import { TaskGlobalModalBody } from "./TaskGlobalModalBody";
import { DirtyEdit, SpecificAddNewModalButtonProps, SpecificEditModalButtonProps } from "../../View/Modals/ModalsTypes";
import { GeneralAddNewModalButton, GeneralEditModalButton } from "../../View/Modals/GeneralModalButtons";
import { makeTaskGlobalValidationSchema } from "./TaskGlobalValidationSchema";
import { tasksGlobalRepository } from "../TasksGlobalController";

export const dirtyTaskEdit: DirtyEdit<Task> = (item, data, dirty, pending = []) => {
    // Serwer pomija pustego właściciela, więc po nieudanej próbie nie potwierdzaj jego usunięcia.
    if (pending.includes("_owner") && !data._owner?.id)
        throw new Error("Poprzednia próba mogła już zapisać właściciela. Wskaż właściciela zadania i zatwierdź ponownie.");
    const columns: Record<string, string> = { _owner: "ownerId", _case: "caseId" };
    const changed = dirty.filter(key => {
        if (key === "_owner") return data._owner?.id !== item._owner?.id;
        if (key === "_case") return data._case?.id !== item._parent?.id;
        return true;
    });
    for (const key of pending) if (!changed.includes(key)) changed.push(key);
    // editInScrum korzysta z tych pól również przy zmianie samego komentarza.
    const { id, name, deadline, status, _owner, _parent } = item;
    const parent = changed.includes("_case") ? data._case : _parent;
    const payload = {
        id, name, deadline, status, _owner, _parent: parent, _case: parent,
        ...Object.fromEntries(changed.map(key => [key, data[key]])),
    };
    return {
        payload,
        formFields: changed,
        fields: changed.map(key => columns[key] ?? key),
        changes: saved => {
            const keys = changed.map(key => key === "_case" ? "_parent" : key);
            if (changed.includes("_owner")) keys.push("ownerId");
            return Object.fromEntries(keys.filter(key => key in saved).map(key => [key, saved[key as keyof Task]]));
        },
    };
};

/** przycisk i modal edycji Task */
export function TaskEditModalButton({
    modalProps: { onEdit, initialData, repository },
    buttonProps,
}: SpecificEditModalButtonProps<Task>) {
    return (
        <GeneralEditModalButton<Task>
            modalProps={{
                onEdit: onEdit,
                ModalBodyComponent: TaskGlobalModalBody,
                modalTitle: "Edycja zadania",
                // repo z FilterableTable (scrum ma własne) — tam ustawiane są currentItems z id
                repository: repository ?? tasksGlobalRepository,
                initialData: initialData,
                dirtyEdit: dirtyTaskEdit,
                editVersion: t => JSON.stringify([t.name, t.description, t.deadline, t.status, t._owner?.id,
                    t._parent?.id, t.estimatedHours, t.hoursMon, t.hoursTue, t.hoursWed, t.hoursThu, t.hoursFri]),
                makeValidationSchema: editing => makeTaskGlobalValidationSchema(editing, initialData),
            }}
            buttonProps={{
                ...buttonProps,
                buttonVariant: "outline-success",
            }}
        />
    );
}

export function TaskAddNewModalButton({ modalProps: { onAddNew, contextData } }: SpecificAddNewModalButtonProps<Task>) {
    return (
        <GeneralAddNewModalButton<Task>
            modalProps={{
                onAddNew: onAddNew,
                ModalBodyComponent: TaskGlobalModalBody,
                contextData,
                modalTitle: "Dodaj zadanie",
                repository: tasksGlobalRepository,
                makeValidationSchema: makeTaskGlobalValidationSchema,
            }}
            buttonProps={{
                buttonCaption: "Dodaj zadanie",
                buttonVariant: "outline-success",
            }}
        />
    );
}
