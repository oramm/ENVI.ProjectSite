import React, { useEffect } from "react";
import { Form } from "../../../View/ui";
import { useFormContext } from "../../../View/Modals/FormContext";
import { ErrorMessage } from "../../../View/Modals/CommonFormComponents/GenericComponents";
import { ModalBodyProps } from "../../../View/Modals/ModalsTypes";
import { PersonSelector } from "../../../View/Modals/CommonFormComponents/BussinesObjectSelectors";
import { personsRepository } from "../RolesController";
import { RoleGroupSelector } from "../../../View/Modals/CommonFormComponents/OtherAttributesSelectors";
import { ContractRoleData } from "../../../../Typings/bussinesTypes";

export function CommonRoleFieldsModalBody({
    isEditing,
    initialData,
    isProjectRole = false,
}: ModalBodyProps<ContractRoleData> & { isProjectRole?: boolean }) {
    const {
        register,
        reset,
        watch,
        formState: { dirtyFields, errors, isValid },
        trigger,
    } = useFormContext();
    const cellphone: string | undefined = watch("_person")?.cellphone?.trim();

    useEffect(() => {
        const resetData: Partial<ContractRoleData> = {
            name: initialData?.name || "",
            description: initialData?.description || "",
            groupName: initialData?.groupName || "",
            fidmanPhoneConsent: !!initialData?.fidmanPhoneConsent,
            _person: initialData?._person,
        };
        reset(resetData);
        trigger();
    }, [initialData, reset]);

    return (
        <>
            <RoleGroupSelector />

            <Form.Group controlId="name">
                <Form.Label>Nazwa roli</Form.Label>
                <Form.Control
                    placeholder="Podaj nazwę roli"
                    isInvalid={!!errors?.name}
                    isValid={!errors?.name}
                    {...register("name")}
                />
                <ErrorMessage name="name" errors={errors} />
            </Form.Group>

            <Form.Group controlId="description">
                <Form.Label>Opis</Form.Label>
                <Form.Control
                    as="textarea"
                    rows={2}
                    placeholder="Podaj opis roli"
                    isInvalid={!!errors?.description}
                    isValid={!errors?.description}
                    {...register("description")}
                />
                <ErrorMessage name="description" errors={errors} />
            </Form.Group>
            <Form.Group controlId="_person" className="tw-mb-6">
                <Form.Label>Osoba</Form.Label>
                <PersonSelector name="_person" />
            </Form.Group>

            <div className="tw-border-ps tw-border-solid tw-border-ps-border tw-rounded-ps-md tw-p-2 tw-mb-4" style={{ background: "#f3f8ff", borderColor: "#b6d4fe" }}>
                <Form.Check
                    type="checkbox"
                    id="fidmanPhoneConsent"
                    className="tw-font-ps-medium"
                    label="Pokaż telefon tej osoby stronom kontraktu w FIDmanie"
                    {...register("fidmanPhoneConsent")}
                />
                {watch("_person") && (
                    <div className="tw-text-ps-sm tw-text-ps-text-secondary tw-pl-6">
                        {cellphone
                            ? `Telefon komórkowy z danych osoby w PS: ${cellphone}.`
                            : "Ta osoba nie ma telefonu komórkowego w swoich danych w PS. Zgoda zostanie zapisana, a telefon pokaże się stronom, gdy ktoś go dopisze."}
                    </div>
                )}
                <div className="tw-text-ps-sm tw-text-ps-text-secondary tw-pl-6">
                    {isProjectRole
                        ? "Dotyczy wszystkich kontraktów tego projektu, które PS wysyła do FIDmana (zakładka „Zespół”)."
                        : "Dotyczy tylko tego kontraktu i tylko wtedy, gdy PS wysyła go do FIDmana (zakładka „Zespół”)."}{" "}
                    Bez zaznaczenia strony widzą tylko imię i nazwisko, nazwę roli i e-mail.
                </div>
            </div>
        </>
    );
}
