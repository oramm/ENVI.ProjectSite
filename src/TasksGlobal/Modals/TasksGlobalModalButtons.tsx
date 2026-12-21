import React, { useEffect } from "react";
import { Task } from "../../../Typings/bussinesTypes";
import { TaskGlobalModalBody } from "./TaskGlobalModalBody";
import { SpecificAddNewModalButtonProps, SpecificEditModalButtonProps } from "../../View/Modals/ModalsTypes";
import { GeneralAddNewModalButton, GeneralEditModalButton } from "../../View/Modals/GeneralModalButtons";
import { makeTaskGlobalValidationSchema } from "./TaskGlobalValidationSchema";
import { tasksGlobalRepository } from "../TasksGlobalController";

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
                editVersion: t => JSON.stringify([t.name, t.description, t.deadline, t.status, t._owner?.id,
                    t._parent?.id, t.estimatedHours, t.hoursMon, t.hoursTue, t.hoursWed, t.hoursThu, t.hoursFri]),
                makeValidationSchema: makeTaskGlobalValidationSchema,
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
