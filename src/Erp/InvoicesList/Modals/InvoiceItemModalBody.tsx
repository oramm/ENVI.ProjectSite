import React, { useEffect, useRef, useState } from "react";
import { Col, Form, Row } from "../../../View/ui";
import { useFormContext } from "../../../View/Modals/FormContext";
import { ModalBodyProps } from "../../../View/Modals/ModalsTypes";
import { InvoiceItem } from "../../../../Typings/bussinesTypes";
import { useInvoice } from "../InvoiceDetails/InvoiceDetails";
import MainSetup from "../../../React/MainSetupReact";
import { ErrorMessage, ValueInPLNInput } from "../../../View/Modals/CommonFormComponents/GenericComponents";

export function InvoiceItemModalBody({ initialData }: ModalBodyProps<InvoiceItem>) {
    const {
        register,
        reset,
        watch,
        formState: { errors },
        trigger,
    } = useFormContext();
    const { invoice } = useInvoice();
    const descriptionLength = (watch("description") as string | undefined)?.length || 0;
    useEffect(() => {
        console.log("InvoiceModalBody useEffect", initialData);
        const resetData = {
            _parent: initialData?._parent || invoice,
            description: initialData?.description || "",
            quantity: initialData?.quantity || 1,
            unitPrice: initialData?.unitPrice,
            vatTax: initialData?.vatTax || 23,
            _editor: MainSetup.getCurrentUserAsPerson(),
        };
        reset(resetData);
        trigger();
    }, [initialData, reset]);

    return (
        <>
            <Form.Group controlId="description">
                <div className="tw-flex tw-justify-between tw-items-center">
                    <Form.Label className="tw-mb-0">Opis</Form.Label>
                    <Form.Text className={`tw-mb-0 ${descriptionLength >= 512 ? "tw-text-ps-danger" : "tw-text-ps-text-secondary"}`}>
                        {descriptionLength}/512 znaków
                    </Form.Text>
                </div>
                <Form.Control
                    as="textarea"
                    rows={4}
                    maxLength={512}
                    placeholder="Dodaj komentarz"
                    isValid={!errors?.description}
                    isInvalid={!!errors?.description}
                    {...register("description")}
                />
                <ErrorMessage name="description" errors={errors} />
            </Form.Group>
            <Row>
                <Form.Group as={Col} controlId="quantity">
                    <Form.Label>Ilość</Form.Label>
                    <Form.Control
                        type="number"
                        min="1"
                        isValid={!errors?.quantity}
                        isInvalid={!!errors?.quantity}
                        {...register("quantity")}
                    />
                    <ErrorMessage name="quantity" errors={errors} />
                </Form.Group>
                <Form.Group as={Col} controlId="unitPrice">
                    <Form.Label>Cena jedn.</Form.Label>
                    <ValueInPLNInput name="unitPrice" />
                </Form.Group>
                <Form.Group as={Col} controlId="vatTax">
                    <Form.Label>Stawka VAT</Form.Label>
                    <Form.Control
                        type="number"
                        min="1"
                        isValid={!errors?.vatTax}
                        isInvalid={!!errors?.vatTax}
                        {...register("vatTax")}
                    />
                    <ErrorMessage name="vatTax" errors={errors} />
                </Form.Group>
            </Row>
        </>
    );
}
