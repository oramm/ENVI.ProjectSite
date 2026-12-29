/**
 * parametry body modalu z formularzem
 * @param isEditing - czy modal jest w trybie edycji trzeba przekazać do do body bo część pól jest różna w trybie edycji i dodawania
 * @param initialData - dane inicjalne do wyświetlenia w formularzu
 * @param additionalProps - dodatkowe właściwości przekazywane do body - np. inne komponenty - patrz OurContractAddNewModalButton
 */

import type { ReactNode } from "react";
import type { FieldValues } from "react-hook-form";
import RepositoryReact from "../../React/RepositoryReact";
import * as yup from "yup";
import { ButtonProps } from "../ui";
import { ButtonVariant } from "../ui";
import type { ActionLayout } from "../Resultsets/CommonComponents";
import { RepositoryDataItem } from "../../../Typings/bussinesTypes";

export type ModalBodyProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    isEditing: boolean;
    initialData?: DataItemType;
    contextData?: unknown;
    additionalProps?: any;
};

/**
 * Zawartość okna. `initialValues` podaje wartości pól przed pierwszym rysowaniem: bez niego okno rysuje się puste,
 * a potem drugi raz po `reset` w efekcie. Sam `reset` zostaje dla zmiany `initialData` w otwartym oknie.
 */
export type ModalBody<DataItemType extends RepositoryDataItem = RepositoryDataItem> = React.ComponentType<ModalBodyProps<DataItemType>> & {
    initialValues?: (props: ModalBodyProps<DataItemType>) => FieldValues;
};

/**
 * Callback wołany po udanym zapisie w repozytorium.
 *
 * Może być asynchroniczny — `GeneralModal` na niego CZEKA. Dzięki temu błąd domknięcia
 * zapisu (np. PUT konta systemowego v2) trafia do paska błędu modala zamiast zniknąć
 * jako odrzucona obietnica, której nikt nie odbiera.
 *
 * `submitted` to obiekt wysłany na serwer: wiersz z repozytorium scalony z formularzem.
 * Handler, który po zapisie domyka dane osobnymi żądaniami, bierze wartości formularza
 * STĄD, nie z `object` — `object` to odpowiedź serwera i nie musi ich odbijać (panel
 * uprawnień dostaje świeży odczyt wiersza bez roli, e-maila i flagi FIDmana z formularza).
 * Przekazywane tylko przy edycji bez plików.
 */
export type ModalSaveCallback<DataItemType extends RepositoryDataItem = RepositoryDataItem> = (
    object: DataItemType,
    submitted?: DataItemType
) => void | Promise<void>;

/** false wstrzymuje cały zapis, także zapis rekordu bazowego. */
export type ModalBeforeSubmit = (data: FieldValues) => boolean | Promise<boolean>;

type GeneralModalButtonModalProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    ModalBodyComponent: ModalBody<DataItemType>;
    additionalModalBodyProps?: any;
    modalTitle: string;
    modalSubtitle?: string;
    headerBadge?: ReactNode;
    repository: RepositoryReact<DataItemType>;
    makeValidationSchema?: (isEditing: boolean) => yup.ObjectSchema<any>;
    contextData?: unknown;
    size?: "sm" | "lg" | "xl" | undefined;
    /**
     * Czy modal ma wymuszać utrzymanie focusu w swoim obrębie (`enforceFocus`).
     * Domyślnie `true`. Ustaw `false`, gdy modal hostuje panel boczny (`InlineCreateDrawer`)
     * renderowany poza DOM modala — inaczej trap focusu blokuje wpisywanie w panelu.
     */
    enforceFocus?: boolean;
};

export type GeneralModalButtonButtonProps = {
    "data-pomoc"?: string;
    buttonCaption?: string;
    buttonVariant?: ButtonVariant;
    buttonSize?: ButtonProps["size"];
    buttonIsActive?: boolean;
    buttonIsDisabled?: boolean;
    layout?: ActionLayout;
};

export type GeneralModalButtonProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    modalProps: GeneralModalButtonModalProps<DataItemType>;
    buttonProps: GeneralModalButtonButtonProps;
};

type GeneralAddNewModalButtonModalProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> =
    GeneralModalButtonModalProps<DataItemType> & {
        onAddNew: ModalSaveCallback<DataItemType>;
        initialData?: DataItemType;
    };

type GeneralAddNewModalButtonButtonProps = GeneralModalButtonButtonProps & {
    buttonCaption: string;
};

export type GeneralAddNewModalButtonProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    modalProps: GeneralAddNewModalButtonModalProps<DataItemType>;
    buttonProps: GeneralAddNewModalButtonButtonProps;
};

/** Edycja JSON w drzewie odświeżanym po zapisie. Odpowiedź może powtarzać nieaktualny kontekst. */
export type DirtyEdit<T> = (item: T, data: FieldValues, dirty: string[], pending?: string[]) => {
    formFields: string[];
    payload: T;
    fields: string[];
    changes: (response: T) => Partial<T>;
};

type GeneralEditModalButtonModalProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> =
    GeneralModalButtonModalProps<DataItemType> & {
        onEdit: ModalSaveCallback<DataItemType>;
        beforeSubmit?: ModalBeforeSubmit;
        /** Ustala dane na czas otwarcia i wykrywa zmianę edytowanych pól w źródle. */
        editVersion?: (item: DataItemType) => string;
        specialActionRoute?: string;
        specialRetrieveActionRoute?: string;
        initialData: DataItemType;
        fieldsToUpdate?: string[];
        dirtyEdit?: DirtyEdit<DataItemType>;
        shouldRetrieveDataBeforeEdit?: boolean;
    };

export type GeneralEditModalButtonProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    modalProps: GeneralEditModalButtonModalProps<DataItemType>;
    buttonProps?: GeneralEditModalButtonButtonProps;
    /** Sterowanie z zewnątrz zastępuje przycisk otwierający. */
    show?: boolean;
    onClose?: () => void;
};

export type GeneralEditModalButtonButtonProps = GeneralModalButtonButtonProps & {
    onClick?: () => void;
};

type GeneralDeleteModalButtonModalProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = Omit<
    GeneralModalButtonModalProps<DataItemType>,
    "ModalBodyComponent"
> & {
    onDelete: (objectId: number) => void;
    initialData: DataItemType;
};

type GeneralDeleteModalButtonButtonProps = GeneralModalButtonButtonProps & {
    buttonCaption?: string;
};

export type GeneralDeleteModalButtonProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    modalProps: GeneralDeleteModalButtonModalProps<DataItemType>;
    buttonProps?: GeneralDeleteModalButtonButtonProps;
};

type GeneralCopyModalButtonModalProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = Omit<
    GeneralModalButtonModalProps<DataItemType>,
    "ModalBodyComponent"
> & {
    onCopy: (copiedData: DataItemType) => void;
    initialData: DataItemType;
};

type GeneralCopyModalButtonButtonProps = GeneralModalButtonButtonProps & {
    buttonCaption?: string;
};

export type GeneralCopyModalButtonProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    modalProps: GeneralCopyModalButtonModalProps<DataItemType>;
    buttonProps?: GeneralCopyModalButtonButtonProps;
};

type SpecificAddNewModalButtonModalProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = Omit<
    GeneralAddNewModalButtonModalProps<DataItemType>,
    "ModalBodyComponent" | "modalTitle" | "repository"
> & {
    repository?: RepositoryReact<DataItemType>;
};

type SpecificAddNewModalButtonButtonProps = GeneralAddNewModalButtonButtonProps;

export type SpecificAddNewModalButtonProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    modalProps: SpecificAddNewModalButtonModalProps<DataItemType>;
    buttonProps?: SpecificAddNewModalButtonButtonProps;
};

type SpecificEditModalButtonModalProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = Omit<
    GeneralEditModalButtonModalProps<DataItemType>,
    "ModalBodyComponent" | "modalTitle" | "repository"
> & {
    repository?: RepositoryReact<DataItemType>;
    onEdit: ModalSaveCallback<DataItemType>;
    initialData: DataItemType;
};

export type SpecificEditModalButtonProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    modalProps: SpecificEditModalButtonModalProps<DataItemType>;
    buttonProps?: GeneralModalButtonButtonProps;
};

type SpecificDeleteModalButtonModalProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = Omit<
    GeneralDeleteModalButtonModalProps<DataItemType>,
    "ModalBodyComponent" | "modalTitle" | "repository"
> & {
    onDelete: (objectId: number) => void;
    initialData: DataItemType;
    repository: RepositoryReact<DataItemType>;
};

type SpecificDeleteModalButtonButtonProps = GeneralDeleteModalButtonButtonProps;

export type SpecificDeleteModalButtonProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    modalProps: SpecificDeleteModalButtonModalProps<DataItemType>;
    buttonProps?: SpecificDeleteModalButtonButtonProps;
};

type SpecificCopyModalButtonModalProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = Omit<
    GeneralCopyModalButtonModalProps<DataItemType>,
    "ModalBodyComponent" | "modalTitle" | "repository"
> & {
    onCopy: (copiedData: DataItemType) => void;
    initialData: DataItemType;
    repository: RepositoryReact<DataItemType>;
};

type SpecificCopyModalButtonButtonProps = GeneralCopyModalButtonButtonProps;

export type SpecificCopyModalButtonProps<DataItemType extends RepositoryDataItem = RepositoryDataItem> = {
    modalProps: SpecificCopyModalButtonModalProps<DataItemType>;
    buttonProps?: SpecificCopyModalButtonButtonProps;
};

export type additionalFieldsKeysValue = {
    name: string;
    value: string;
};
