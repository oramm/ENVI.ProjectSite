import React, { useEffect, useRef, useState } from "react";
import { Form, Spinner, Alert, Button } from "../../../View/ui";
import { LetterModalBody, letterInitialValues } from "./LetterModalBody";
import { useFormContext } from "../../../View/Modals/FormContext";
import { ModalBodyProps } from "../../../View/Modals/ModalsTypes";
import {
    AiUsageInfo,
    Contract,
    EntityData,
    IncomingLetterContract,
    IncomingLetterNumberCheck,
    OurLetterContract,
} from "../../../../Typings/bussinesTypes";
import { AiMetaInfo } from "../../../View/CommonComponents/AiMetaInfo";
import { entitiesRepository } from "../LettersController";
import { ErrorMessage } from "../../../View/Modals/CommonFormComponents/GenericComponents";
import { EntitySelector } from "../../../View/Modals/CommonFormComponents/BussinesObjectSelectors";
import { IncomingLetterStatusSelector } from "../../../View/Modals/CommonFormComponents/StatusSelectors";
import MainSetup from "../../../React/MainSetupReact";
import { EntityInlineCreateDrawer } from "../../../View/Modals/InlineCreateDrawers";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import { GDDocFileIconLink } from "../../../View/Resultsets/CommonComponents";

type Props = ModalBodyProps<OurLetterContract | IncomingLetterContract>;

const incomingLetterFields = ({ initialData }: Props) => ({
    _entitiesMain: initialData?._entitiesMain,
    number: initialData?.number || "",
    hasNoNumber: 0,
    numberConflictDetected: 0,
    duplicateNumberConfirmedFor: "",
    status: initialData?.status || MainSetup.IncomingLetterStatus.RESPONSE_REQUIRED,
});
IncomingLetterModalBody.initialValues = (props: Props) => ({ ...letterInitialValues(props), ...incomingLetterFields(props) });

/**Wywoływana w ProjectsSelector jako props  */
export function IncomingLetterModalBody(props: Props) {
    const initialData = props.initialData;
    const {
        register,
        setValue,
        watch,
        formState: { errors },
    trigger,
        control,
    } = useFormContext();

    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [analysisError, setAnalysisError] = useState<string | null>(null);
    const [confidenceScores, setConfidenceScores] = useState<Record<string, number>>({});
    const [aiMeta, setAiMeta] = useState<{
        _model?: string;
        _usage?: AiUsageInfo;
    } | null>(null);
    const [showCreateSender, setShowCreateSender] = useState(false);
    const [numberCheck, setNumberCheck] = useState<IncomingLetterNumberCheck | null>(null);
    const [isCheckingNumber, setIsCheckingNumber] = useState(false);
    const [numberCheckError, setNumberCheckError] = useState<string | null>(null);
    const [generatedNumberError, setGeneratedNumberError] = useState<string | null>(null);
    const [isGeneratingNumber, setIsGeneratingNumber] = useState(false);

    const currentStatus = watch("status");
    const hasNoNumber = Number(watch("hasNoNumber")) === 1;
    const contract = watch("_contract") as Contract | undefined;
    const contractId = contract?.id;
    const numberRegistration = register("number");

    useEffect(() => {
        for (const [name, value] of Object.entries(incomingLetterFields(props)))
            setValue(name, value, { shouldDirty: false, shouldValidate: true });
    }, [initialData, setValue]);

    useEffect(() => {
        let ignore = false;
        setGeneratedNumberError(null);
        setIsGeneratingNumber(false);
        if (props.isEditing || !hasNoNumber) return;

        setValue("number", "", { shouldValidate: true });
        if (!contractId) return;

        setIsGeneratingNumber(true);
        void ToolsFetch.fetchWithRetry(MainSetup.serverUrl + "letters/incoming-number-check", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contractId }),
        })
            .then((result: IncomingLetterNumberCheck) => {
                if (!ignore) setValue("number", result.suggestedNumber, { shouldValidate: true });
            })
            .catch((error) => {
                if (!ignore) {
                    setGeneratedNumberError(
                        error instanceof Error ? error.message : "Nie udało się wyznaczyć numeru pisma."
                    );
                }
            })
            .finally(() => {
                if (!ignore) setIsGeneratingNumber(false);
            });

        return () => {
            ignore = true;
        };
    }, [contractId, hasNoNumber, props.isEditing, setValue]);

    async function checkNumber(value: string) {
        const number = value.trim();
        setNumberCheck(null);
        setNumberCheckError(null);
        setValue("numberConflictDetected", 0, { shouldValidate: true });
        setValue("duplicateNumberConfirmedFor", "", { shouldValidate: true });
        if (props.isEditing || hasNoNumber || !number) return;

        setIsCheckingNumber(true);
        try {
            const result = (await ToolsFetch.fetchWithRetry(
                MainSetup.serverUrl + "letters/incoming-number-check",
                {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ number }),
                }
            )) as IncomingLetterNumberCheck;
            if (result.hasConflicts) {
                setNumberCheck(result);
                setValue("numberConflictDetected", 1, { shouldValidate: true });
            }
        } catch (error) {
            setNumberCheckError(error instanceof Error ? error.message : "Nie udało się sprawdzić numeru pisma.");
        } finally {
            setIsCheckingNumber(false);
        }
    }

    function setNoNumber(checked: boolean) {
        setValue("hasNoNumber", checked ? 1 : 0, { shouldDirty: true, shouldValidate: true });
        setValue("number", "", { shouldDirty: true, shouldValidate: true });
        setValue("numberConflictDetected", 0, { shouldValidate: true });
        setValue("duplicateNumberConfirmedFor", "", { shouldValidate: true });
        setNumberCheck(null);
        setNumberCheckError(null);
    }

    const getConfidenceClass = (fieldName: string) => {
        // If the form has validation errors for this field, let validation classes take precedence.
        // errors is from useFormContext above.
        // @ts-ignore
        if (errors && (errors as any)[fieldName]) return '';
        const score = confidenceScores[fieldName];
        if (score === 3) return 'ui-is-valid';
        if (score === 2) return 'is-warning';
        if (score === 1) return 'is-warning';
        return '';
    };

    const normalizeDateToISO = (value: any): string | null => {
        if (!value && value !== 0) return null;
        if (value instanceof Date) return value.toISOString().split('T')[0];
        if (typeof value !== 'string') return null;
        const v = value.trim();
        if (!v) return null;
        // If already ISO-like YYYY-MM-DD
        const isoMatch = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (isoMatch) return v;
        // Match dd.mm.yyyy or d.m.yyyy
        const dmy = v.match(/^(\d{1,2})[\.\/-](\d{1,2})[\.\/-](\d{4})$/);
        if (dmy) {
            const day = dmy[1].padStart(2, '0');
            const month = dmy[2].padStart(2, '0');
            const year = dmy[3];
            return `${year}-${month}-${day}`;
        }
        const parsed = new Date(v);
        if (!isNaN(parsed.getTime())) return parsed.toISOString().split('T')[0];
        return null;
    };

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        setIsAnalyzing(true);
        setAnalysisError(null);
        setConfidenceScores({});
        setAiMeta(null);

        const formData = new FormData();
        formData.append('file', file);

        const uploadWithXhr = (url: string, data: FormData) =>
            new Promise<any>((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhr.open('POST', url, true);
                xhr.withCredentials = true;
                xhr.onload = () => {
                    if (xhr.status >= 200 && xhr.status < 300) {
                        try {
                            const json = JSON.parse(xhr.responseText);
                            resolve(json);
                        } catch (e) {
                            reject(new Error('Invalid JSON response from server'));
                        }
                    } else {
                        try {
                            const err = JSON.parse(xhr.responseText);
                            reject(new Error(err.errorMessage || xhr.statusText || 'Upload failed'));
                        } catch (_e) {
                            reject(new Error(xhr.statusText || 'Upload failed'));
                        }
                    }
                };
                xhr.onerror = () => reject(new Error('Network error during file upload'));
                const fd = new FormData();
                for (const pair of Array.from(data.entries())) {
                    const [k, v] = pair as [string, any];
                    if (v instanceof File) fd.append(k, v, v.name);
                    else fd.append(k, v);
                }
                xhr.send(fd);
            });

        try {
            const result = await uploadWithXhr(MainSetup.serverUrl + 'letters/analyze', formData);
            //console.log('AI analysis raw result:', result);

            // set returned fields
            const newScores: Record<string, number> = {};
            for (const key in result) {
                const field = result[key];
                if (field && field.value !== undefined) {
                    let valueToSet: any = field.value;
                    if (key.toLowerCase().includes('date')) {
                        const iso = normalizeDateToISO(valueToSet);
                        //console.log(`AI field ${key} original:`, valueToSet, 'normalized:', iso);
                        valueToSet = iso || "";
                    }
                    setValue(key, valueToSet, { shouldValidate: true, shouldDirty: true });
                }
                if (field && field.confidence) {
                    newScores[key] = field.confidence;
                }
            }
            setConfidenceScores(newScores);
            if (result._model || result._usage) {
                setAiMeta({ _model: result._model, _usage: result._usage });
            }
            try {
                await trigger(["creationDate", "registrationDate", "responseDueDate"] as any);
            } catch (e) {
                // ignore
            }

            // set file input to the same File
            if (fileInputRef.current) {
                try {
                    const dt = new DataTransfer();
                    dt.items.add(file);
                    fileInputRef.current.files = dt.files;
                    setValue('file', dt.files, { shouldValidate: true, shouldDirty: true });
                } catch (e) {
                    console.warn('Could not set file input programmatically', e);
                }
            }
        } catch (err) {
            if (err instanceof Error) setAnalysisError(err.message);
        } finally {
            setIsAnalyzing(false);
        }
    };

    return (
        <>
            <Form.Group controlId="fileAnalysis" className="tw-mb-4 tw-p-4 tw-bg-ps-surface-subtle tw-border-ps tw-border-solid tw-border-ps-border tw-rounded-ps-md">
                <Form.Label className="tw-font-ps-bold">Analiza AI dokumentu</Form.Label>
                <Form.Control type="file" onChange={handleFileChange} disabled={isAnalyzing} accept=".pdf,.docx" />
                <Form.Text>Załącz pismo (PDF lub DOCX), a my spróbujemy uzupełnić formularz za Ciebie.</Form.Text>
                {isAnalyzing && <div className="tw-mt-2"><Spinner animation="border" size="sm" /> Analizowanie dokumentu...</div>}
                {analysisError && <Alert variant="danger" className="tw-mt-2">{analysisError}</Alert>}
                {aiMeta && <AiMetaInfo _model={aiMeta._model} _usage={aiMeta._usage} />}
            </Form.Group>

            <hr />
            <Form.Group controlId="number">
                <Form.Label>Numer pisma</Form.Label>
                <div className="tw-flex tw-items-start tw-gap-2">
                    <div className="tw-grow">
                        <Form.Control
                            type="text"
                            placeholder={
                                hasNoNumber
                                    ? generatedNumberError ||
                                      (isGeneratingNumber
                                          ? "Wyznaczam numer pisma..."
                                          : contractId
                                            ? "Numer zostanie wygenerowany automatycznie"
                                            : "Wybierz kontrakt")
                                    : "Podaj numer"
                            }
                            disabled={hasNoNumber}
                            isInvalid={!!errors?.number}
                            isValid={!hasNoNumber && !errors?.number}
                            {...numberRegistration}
                            onBlur={(event) => {
                                numberRegistration.onBlur(event);
                                void checkNumber(event.currentTarget.value);
                            }}
                            className={getConfidenceClass("number")}
                        />
                        <ErrorMessage errors={errors} name={"number"} />
                    </div>
                    {!props.isEditing && (
                        <Button
                            type="button"
                            variant={hasNoNumber ? "success" : "outline-success"}
                            className="tw-whitespace-nowrap"
                            aria-pressed={hasNoNumber}
                            onClick={() => setNoNumber(!hasNoNumber)}
                        >
                            Brak numeru
                        </Button>
                    )}
                </div>
                <input type="hidden" {...register("hasNoNumber")} />
                <input type="hidden" {...register("numberConflictDetected")} />
                <input type="hidden" {...register("duplicateNumberConfirmedFor")} />
                {isCheckingNumber && <Form.Text className="tw-block">Sprawdzam, czy numer już istnieje…</Form.Text>}
                {numberCheckError && <Alert variant="danger" className="tw-mt-2">{numberCheckError}</Alert>}
                {numberCheck && (
                    <Alert variant="warning" className="tw-mt-2">
                        <Alert.Heading as="h6">
                            {numberCheck.conflicts.length === 1
                                ? "Pismo o tym numerze jest już w rejestrze"
                                : numberCheck.conflicts.length > 1
                                  ? "Pisma o tym numerze lub z jego sufiksem są już w rejestrze"
                                  : "Taki numer występuje już w rejestrze"}
                        </Alert.Heading>
                        {numberCheck.conflicts.length > 0 && (
                            <p>
                                {numberCheck.conflicts.length === 1
                                    ? "Sprawdź istniejące pismo przed utworzeniem kolejnego wpisu."
                                    : "Sprawdź poniższe pisma przed utworzeniem kolejnego wpisu."}
                            </p>
                        )}
                        {numberCheck.conflicts.length ? (
                            <div className="tw-mb-2">
                                {numberCheck.conflicts.map((conflict) => (
                                    <div key={conflict.id} className={numberCheck.conflicts.length > 1 ? "tw-mb-2" : undefined}>
                                        <div className="tw-flex tw-items-start tw-gap-2">
                                            <div className="tw-grow [overflow-wrap:anywhere]" style={{ minWidth: 0 }}>
                                                <strong>{conflict.number}</strong>, {conflict.senderNames || "podmiot nieustalony"}, kontrakt {conflict.contractNumber}, data pisma {String(conflict.creationDate).slice(0, 10)}
                                                {conflict.description ? `, ${conflict.description}` : ""}
                                            </div>
                                            {conflict.documentUrl && (
                                                <span className="tw-shrink-0" title="Otwórz dokument na Dysku Google">
                                                    <GDDocFileIconLink layout="horizontal" folderUrl={conflict.documentUrl} />
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="tw-mb-2">
                                Pismo o tym numerze lub z jego sufiksem znajduje się poza Twoim zakresem dostępu.
                            </p>
                        )}
                        <Form.Check
                            type="checkbox"
                            label={`Sprawdziłem: to nie jest duplikat. Dodaj jako ${numberCheck.suggestedNumber}`}
                            onChange={(event) =>
                                setValue(
                                    "duplicateNumberConfirmedFor",
                                    event.currentTarget.checked ? String(watch("number") || "").trim() : "",
                                    { shouldDirty: true, shouldValidate: true }
                                )
                            }
                        />
                        <ErrorMessage errors={errors} name={"duplicateNumberConfirmedFor"} />
                    </Alert>
                )}
            </Form.Group>
            <LetterModalBody {...props} fileInputRef={fileInputRef} getConfidenceClass={getConfidenceClass} />
            <IncomingLetterStatusSelector />
            {currentStatus === MainSetup.IncomingLetterStatus.RESPONSE_SENT && (
                <Form.Group controlId="relatedLetterNumber">
                    <Form.Label>Odpowiedź IK</Form.Label>
                    <Form.Control
                        type="text"
                        isInvalid={!!errors?.responseIKNumber}
                        isValid={!errors?.responseIKNumber}
                        {...register("responseIKNumber")}
                    />
                    <ErrorMessage errors={errors} name={"responseIKNumber"} />
                </Form.Group>
            )}
            <Form.Group>
                <Form.Label>Nadawca</Form.Label>
                <EntitySelector name="_entitiesMain" multiple={true} onRequestCreate={() => setShowCreateSender(true)} />
            </Form.Group>
            <input type="hidden" {...register("isOur")} value="false" />
            <EntityInlineCreateDrawer
                show={showCreateSender}
                onHide={() => setShowCreateSender(false)}
                title="Nowy podmiot (nadawca)"
                repository={entitiesRepository}
                onCreated={(created: EntityData) => {
                    const current = (watch("_entitiesMain") as EntityData[]) || [];
                    setValue("_entitiesMain", [...current, created], { shouldValidate: true });
                }}
            />
        </>
    );
}
