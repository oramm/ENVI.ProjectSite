import PrivacyAcknowledgement from "../../../Privacy/PrivacyAcknowledgement";
import { PRIVACY_REQUIRED } from "../../../Privacy/privacyApi";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, Card, Col, Container, Form, ListGroup, Row, Spinner, Table } from "../../../View/ui";
import { useParams } from "react-router-dom";
import ProfileImportModal from "../Import/ProfileImportModal";
import {
    createPublicProfileSubmissionApi,
    isPublicProfileSubmissionApiError,
    PublicProfileSubmissionApi,
    PublicProfileSubmissionApiError,
} from "./publicProfileSubmissionApi";
import { createPublicProfileSubmissionImportApi } from "./publicProfileSubmissionImportApi";
import { PublicProfilePrivacyNotice } from "./PublicProfilePrivacyNotice";
import {
    PublicProfileSubmissionDraftEducationItem,
    PublicProfileSubmissionDraftExperienceItem,
    PublicProfileSubmissionDraftResponseDto,
    PublicProfileSubmissionDraftSkillItem,
    PublicProfileSubmissionInfoDto,
} from "./publicProfileSubmissionApi.types";

// ---------------------------------------------------------------------------
// Step state machine
// ---------------------------------------------------------------------------

type Step = "landing" | "verify" | "privacy" | "draft" | "submitted";

// ---------------------------------------------------------------------------
// Human-readable error messages for domain error codes
// ---------------------------------------------------------------------------

function domainErrorMessage(err: PublicProfileSubmissionApiError): string {
    switch (err.domainCode) {
        case "PUBLIC_TOKEN_INVALID":
            return "Link jest nieprawidlowy lub zostal uniewazniony.";
        case "PUBLIC_TOKEN_EXPIRED":
            return "Link wygasl. Popros o wygenerowanie nowego.";
        case "EMAIL_CODE_INVALID":
            return "Kod weryfikacyjny jest nieprawidlowy. Sprawdz i sprobuj ponownie.";
        case "EMAIL_CODE_EXPIRED":
            return "Kod weryfikacyjny wygasl. Wyslij nowy kod.";
        case "EMAIL_VERIFY_RATE_LIMITED":
            return "Zbyt wiele prob. Sprobuj pozniej lub popros o nowy link.";
        case "EMAIL_VERIFY_REQUIRED":
            return "Sesja wygasla. Zweryfikuj email ponownie.";
        case "SUBMISSION_ALREADY_CLOSED":
            return "Zgloszenie zostalo juz zamkniete.";
        case "SUBMISSION_NOT_FOUND":
            return "Zgloszenie nie zostalo znalezione.";
        case "DRAFT_VALIDATION_FAILED":
            return "Dane draftu sa niepoprawne. Sprawdz formularz.";
        case "FORBIDDEN":
            return "Brak dostepu.";
        default:
            return "Wystapil nieoczekiwany blad.";
    }
}

function formatError(error: unknown): string {
    if (isPublicProfileSubmissionApiError(error)) {
        return domainErrorMessage(error);
    }
    return error instanceof Error ? error.message : String(error);
}

const submissionStatusLabel: Record<string, string> = {
    DRAFT: "Wersja robocza",
    SUBMITTED: "Wysłane",
    CLOSED: "Zamknięte",
};

const itemStatusLabel: Record<string, string> = {
    PENDING: "Oczekuje",
    ACCEPTED: "Zaakceptowane",
    REJECTED: "Odrzucone",
};

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function PublicProfileSubmissionPage() {
    const { token } = useParams<{ token: string }>();

    // -- State machine step --
    const [step, setStep] = useState<Step>("landing");

    // -- Landing (W3) --
    const [submissionInfo, setSubmissionInfo] = useState<PublicProfileSubmissionInfoDto | null>(null);
    const [isLoadingInfo, setIsLoadingInfo] = useState(true);

    // -- Verify (W4) --
    const [email, setEmail] = useState("");
    const [otpCode, setOtpCode] = useState("");
    const [codeSent, setCodeSent] = useState(false);
    const [codeExpiresAt, setCodeExpiresAt] = useState<string | null>(null);
    const [isSendingCode, setIsSendingCode] = useState(false);
    const [isConfirmingCode, setIsConfirmingCode] = useState(false);

    // -- Draft (W5) --
    const [draftData, setDraftData] = useState<PublicProfileSubmissionDraftResponseDto | null>(null);
    const [isLoadingDraft, setIsLoadingDraft] = useState(false);
    const [isSavingDraft, setIsSavingDraft] = useState(false);

    // -- Import modal (W6) --
    const [showImportModal, setShowImportModal] = useState(false);

    // -- Submit (W7) --
    const [isSubmitting, setIsSubmitting] = useState(false);

    // -- Messages --
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);

    // -- API instance (stable across steps) --
    const api = useMemo(() => (token ? createPublicProfileSubmissionApi(token) : null), [token]);

    useEffect(() => {
        const requirePrivacy = (event: Event) => {
            if ((event as CustomEvent).detail === token) { setShowImportModal(false); setStep("privacy"); }
        };
        window.addEventListener(PRIVACY_REQUIRED, requirePrivacy);
        return () => window.removeEventListener(PRIVACY_REQUIRED, requirePrivacy);
    }, [token]);

    // Import adapter — created from api object (requires session token to be set before use)
    const importApi = useMemo(() => (api ? createPublicProfileSubmissionImportApi(api) : undefined), [api]);

    // -----------------------------------------------------------------------
    // W3: Landing — load submission info
    // -----------------------------------------------------------------------

    const loadSubmissionInfo = useCallback(async () => {
        if (!api) {
            setIsLoadingInfo(false);
            return;
        }
        setIsLoadingInfo(true);
        setErrorMessage(null);
        try {
            const info = await api.getSubmissionInfo();
            setSubmissionInfo(info);
            // Pre-fill email if available
            if (info.email) {
                setEmail(info.email);
            }
        } catch (error) {
            setErrorMessage(formatError(error));
        } finally {
            setIsLoadingInfo(false);
        }
    }, [api]);

    useEffect(() => {
        loadSubmissionInfo();
    }, [loadSubmissionInfo]);

    // -----------------------------------------------------------------------
    // W4: Email verification
    // -----------------------------------------------------------------------

    async function handleRequestCode() {
        if (!api || !email.trim()) return;
        setIsSendingCode(true);
        setErrorMessage(null);
        setSuccessMessage(null);
        try {
            const resp = await api.requestVerifyCode(email.trim());
            setCodeSent(true);
            setCodeExpiresAt(resp.codeExpiresAt);
            setSuccessMessage("Kod weryfikacyjny zostal wyslany na podany adres email.");
        } catch (error) {
            setErrorMessage(formatError(error));
        } finally {
            setIsSendingCode(false);
        }
    }

    async function handleConfirmCode() {
        if (!api || !email.trim() || !otpCode.trim()) return;
        setIsConfirmingCode(true);
        setErrorMessage(null);
        setSuccessMessage(null);
        try {
            const resp = await api.confirmVerifyCode(email.trim(), otpCode.trim());
            api.setSessionToken(resp.publicSessionToken);
            setSuccessMessage(null);
            // Email identity must be verified before privacy status or profile data.
            setStep("privacy");
        } catch (error) {
            setErrorMessage(formatError(error));
        } finally {
            setIsConfirmingCode(false);
        }
    }

    // -----------------------------------------------------------------------
    // W5: Draft — load and save
    // -----------------------------------------------------------------------

    const loadDraft = useCallback(async () => {
        if (!api) return;
        setIsLoadingDraft(true);
        setErrorMessage(null);
        try {
            const draft = await api.getDraft();
            setDraftData(draft);
        } catch (error) {
            // If session expired, redirect back to verify
            if (isPublicProfileSubmissionApiError(error) && error.domainCode === "EMAIL_VERIFY_REQUIRED") {
                setStep("verify");
                setErrorMessage("Sesja wygasla. Zweryfikuj email ponownie.");
            } else {
                setErrorMessage(formatError(error));
            }
        } finally {
            setIsLoadingDraft(false);
        }
    }, [api]);

    // Load draft on entering the draft step
    useEffect(() => {
        if (step === "draft") {
            loadDraft();
        }
    }, [step, loadDraft]);

    async function handleSaveDraft() {
        if (!api || !draftData) return;
        setIsSavingDraft(true);
        setErrorMessage(null);
        setSuccessMessage(null);
        try {
            const updated = await api.updateDraft({
                experiences: draftData.experiences.map(stripDraftItemMeta),
                educations: draftData.educations.map(stripDraftItemMeta),
                skills: draftData.skills.map(stripDraftItemMeta),
            });
            setDraftData(updated);
            setSuccessMessage("Wersja robocza została zapisana.");
        } catch (error) {
            if (isPublicProfileSubmissionApiError(error) && error.domainCode === "EMAIL_VERIFY_REQUIRED") {
                setStep("verify");
                setErrorMessage("Sesja wygasla. Zweryfikuj email ponownie.");
            } else {
                setErrorMessage(formatError(error));
            }
        } finally {
            setIsSavingDraft(false);
        }
    }

    // -----------------------------------------------------------------------
    // W6: Import done callback
    // -----------------------------------------------------------------------

    function handleImportDone() {
        setShowImportModal(false);
        loadDraft();
    }

    // -----------------------------------------------------------------------
    // W7: Submit
    // -----------------------------------------------------------------------

    async function handleSubmit() {
        if (!api) return;
        setIsSubmitting(true);
        setErrorMessage(null);
        setSuccessMessage(null);
        try {
            await api.submit();
            setStep("submitted");
            setSuccessMessage("Profil zostal wyslany do recenzji. Dziekujemy!");
        } catch (error) {
            if (isPublicProfileSubmissionApiError(error) && error.domainCode === "EMAIL_VERIFY_REQUIRED") {
                setStep("verify");
                setErrorMessage("Sesja wygasla. Zweryfikuj email ponownie.");
            } else {
                setErrorMessage(formatError(error));
            }
        } finally {
            setIsSubmitting(false);
        }
    }

    // -----------------------------------------------------------------------
    // Helpers
    // -----------------------------------------------------------------------

    /** Check if submission is in a terminal state (no further actions) */
    const isTerminal = submissionInfo
        ? submissionInfo.status === "SUBMITTED" || submissionInfo.status === "CLOSED"
        : false;

    const statusBadgeVariant: Record<string, string> = {
        DRAFT: "warning",
        SUBMITTED: "info",
        CLOSED: "secondary",
    };

    // -----------------------------------------------------------------------
    // Render
    // -----------------------------------------------------------------------

    if (!token) {
        return (
            <Container className="tw-py-6">
                <Alert variant="danger">Brak tokenu w URL.</Alert>
            </Container>
        );
    }

    return (
        <Container className="tw-py-6" style={{ maxWidth: 800 }}>
            <h1 className="tw-text-ps-xl tw-font-ps-semibold tw-mb-4">Zgloszenie profilu</h1>

            {errorMessage && (
                <Alert variant="danger" dismissible onClose={() => setErrorMessage(null)}>
                    {errorMessage}
                </Alert>
            )}
            {successMessage && (
                <Alert variant="success" dismissible onClose={() => setSuccessMessage(null)}>
                    {successMessage}
                </Alert>
            )}

            {/* ============================================================ */}
            {/* W3: Landing */}
            {/* ============================================================ */}
            {step === "privacy" && api && <PrivacyAcknowledgement load={api.getPrivacyStatus} acknowledge={api.acknowledgePrivacy}
                onContinue={() => { setErrorMessage(null); setStep("draft"); }}
                logoutLabel="Wróć do weryfikacji" onLogout={async () => { api.setSessionToken(""); setOtpCode(""); setCodeSent(false); setStep("verify"); }} />}
            {step === "landing" && (
                <>
                    {isLoadingInfo ? (
                        <div className="tw-py-6 tw-text-center">
                            <Spinner animation="border" />
                            <div className="tw-mt-2 tw-text-ps-text-secondary">Ladowanie informacji...</div>
                        </div>
                    ) : submissionInfo ? (
                        <Card>
                            <Card.Body>
                                <h5 className="tw-mb-4">Informacje o zgloszeniu</h5>
                                <Row className="tw-mb-2">
                                    <Col sm={4} className="tw-text-ps-text-secondary">Status:</Col>
                                    <Col sm={8}>
                                        <Badge bg={statusBadgeVariant[submissionInfo.status] || "secondary"}>
                                            {submissionStatusLabel[submissionInfo.status] || submissionInfo.status}
                                        </Badge>
                                    </Col>
                                </Row>
                                {submissionInfo.email && (
                                    <Row className="tw-mb-2">
                                        <Col sm={4} className="tw-text-ps-text-secondary">Email:</Col>
                                        <Col sm={8}>{submissionInfo.email}</Col>
                                    </Row>
                                )}
                                {submissionInfo.submittedAt && (
                                    <Row className="tw-mb-2">
                                        <Col sm={4} className="tw-text-ps-text-secondary">Wyslano:</Col>
                                        <Col sm={8}>{submissionInfo.submittedAt}</Col>
                                    </Row>
                                )}
                                {submissionInfo.closedAt && (
                                    <Row className="tw-mb-2">
                                        <Col sm={4} className="tw-text-ps-text-secondary">Zamknieto:</Col>
                                        <Col sm={8}>{submissionInfo.closedAt}</Col>
                                    </Row>
                                )}
                                {submissionInfo.items.length > 0 && (
                                    <Row className="tw-mb-2">
                                        <Col sm={4} className="tw-text-ps-text-secondary">Pozycje:</Col>
                                        <Col sm={8}>{submissionInfo.items.length}</Col>
                                    </Row>
                                )}

                                <hr />

                                {/* ROD-7: klauzula informacyjna widoczna, zanim osoba cokolwiek wpisze */}
                                <PublicProfilePrivacyNotice notice={submissionInfo.privacyNotice} />

                                {isTerminal ? (
                                    <Alert variant="info" className="tw-mb-0">
                                        {submissionInfo.status === "SUBMITTED"
                                            ? "Zgloszenie zostalo juz wyslane i oczekuje na recenzje."
                                            : "Zgloszenie zostalo zamkniete."}
                                    </Alert>
                                ) : (
                                    <Button variant="primary" onClick={() => setStep("verify")}>
                                        Kontynuuj
                                    </Button>
                                )}
                            </Card.Body>
                        </Card>
                    ) : null}
                </>
            )}

            {/* ============================================================ */}
            {/* W4: Email Verification */}
            {/* ============================================================ */}
            {step === "verify" && (
                <Card>
                    <Card.Body>
                        <h5 className="tw-mb-4">Weryfikacja adresu email</h5>
                        <p className="tw-text-ps-text-secondary">
                            Aby kontynuowac, podaj adres email powiazany z tym zgloszeniem. Wyslemy na niego kod weryfikacyjny.
                        </p>

                        <Form.Group className="tw-mb-4">
                            <Form.Label>Adres email</Form.Label>
                            <Form.Control
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="jan@example.com"
                                disabled={isSendingCode || isConfirmingCode}
                            />
                        </Form.Group>

                        {!codeSent ? (
                            <Button
                                variant="primary"
                                onClick={handleRequestCode}
                                disabled={!email.trim() || isSendingCode}
                            >
                                {isSendingCode ? (
                                    <>
                                        <Spinner animation="border" size="sm" className="tw-mr-2" />
                                        Wysylanie...
                                    </>
                                ) : (
                                    "Wyslij kod"
                                )}
                            </Button>
                        ) : (
                            <>
                                {codeExpiresAt && (
                                    <div className="tw-text-ps-sm tw-text-ps-text-secondary tw-mb-2">
                                        Kod wazny do: {codeExpiresAt}
                                    </div>
                                )}
                                <Form.Group className="tw-mb-4">
                                    <Form.Label>Kod weryfikacyjny (6 cyfr)</Form.Label>
                                    <Form.Control
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={6}
                                        value={otpCode}
                                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                                        placeholder="000000"
                                        disabled={isConfirmingCode}
                                        style={{ maxWidth: 200, letterSpacing: "0.3em", fontWeight: 600 }}
                                    />
                                </Form.Group>

                                <div className="tw-flex tw-gap-2">
                                    <Button
                                        variant="primary"
                                        onClick={handleConfirmCode}
                                        disabled={otpCode.length !== 6 || isConfirmingCode}
                                    >
                                        {isConfirmingCode ? (
                                            <>
                                                <Spinner animation="border" size="sm" className="tw-mr-2" />
                                                Weryfikacja...
                                            </>
                                        ) : (
                                            "Potwierdz"
                                        )}
                                    </Button>
                                    <Button
                                        variant="outline-secondary"
                                        onClick={() => {
                                            setCodeSent(false);
                                            setOtpCode("");
                                            setCodeExpiresAt(null);
                                            setErrorMessage(null);
                                            setSuccessMessage(null);
                                        }}
                                        disabled={isConfirmingCode}
                                    >
                                        Wyslij ponownie
                                    </Button>
                                </div>
                            </>
                        )}

                        <div className="tw-mt-4">
                            <Button
                                variant="link"
                                size="sm"
                                className="tw-p-0 tw-text-ps-text-secondary"
                                onClick={() => {
                                    setStep("landing");
                                    setCodeSent(false);
                                    setOtpCode("");
                                    setErrorMessage(null);
                                    setSuccessMessage(null);
                                }}
                            >
                                Wroc do informacji o zgloszeniu
                            </Button>
                        </div>
                    </Card.Body>
                </Card>
            )}

            {/* ============================================================ */}
            {/* W5: Draft Edit */}
            {/* ============================================================ */}
            {step === "draft" && (
                <>
                    {isLoadingDraft ? (
                        <div className="tw-py-6 tw-text-center">
                            <Spinner animation="border" />
                            <div className="tw-mt-2 tw-text-ps-text-secondary">Ładowanie wersji roboczej...</div>
                        </div>
                    ) : draftData ? (
                        <Card>
                            <Card.Body>
                                <div className="tw-flex tw-justify-between tw-items-center tw-mb-4">
                                    <h5 className="tw-mb-0">Edycja wersji roboczej</h5>
                                    <Badge bg={statusBadgeVariant[draftData.status] || "secondary"}>
                                        {submissionStatusLabel[draftData.status] || draftData.status}
                                    </Badge>
                                </div>

                                {/* Experiences */}
                                <DraftExperiencesSection items={draftData.experiences} />

                                {/* Educations */}
                                <DraftEducationsSection items={draftData.educations} />

                                {/* Skills */}
                                <DraftSkillsSection items={draftData.skills} />

                                {draftData.experiences.length === 0 &&
                                    draftData.educations.length === 0 &&
                                    draftData.skills.length === 0 && (
                                        <Alert variant="info">
                                            Wersja robocza jest pusta. Użyj przycisku „Importuj z CV”, aby dodać dane.
                                        </Alert>
                                    )}

                                <hr />

                                {/* ROD-7: przypomnienie o klauzuli tuż przed „Wyślij do recenzji" */}
                                <PublicProfilePrivacyNotice notice={submissionInfo?.privacyNotice} compact />

                                <div className="tw-flex tw-gap-2 tw-flex-wrap">
                                    <Button
                                        variant="outline-secondary"
                                        onClick={() => setShowImportModal(true)}
                                        disabled={isSavingDraft || isSubmitting}
                                    >
                                        Importuj z CV
                                    </Button>
                                    <Button
                                        variant="secondary"
                                        onClick={handleSaveDraft}
                                        disabled={isSavingDraft || isSubmitting}
                                    >
                                        {isSavingDraft ? (
                                            <>
                                                <Spinner animation="border" size="sm" className="tw-mr-2" />
                                                Zapisywanie...
                                            </>
                                        ) : (
                                            "Zapisz draft"
                                        )}
                                    </Button>
                                    <Button
                                        variant="primary"
                                        onClick={handleSubmit}
                                        disabled={isSavingDraft || isSubmitting}
                                    >
                                        {isSubmitting ? (
                                            <>
                                                <Spinner animation="border" size="sm" className="tw-mr-2" />
                                                Wysylanie...
                                            </>
                                        ) : (
                                            "Wyslij do recenzji"
                                        )}
                                    </Button>
                                </div>

                                <div className="tw-text-ps-sm tw-text-ps-text-secondary tw-mt-4">
                                    Pozycje zaimportowane z CV pozostaja w drafcie i sa wysylane razem z profilem.
                                </div>
                            </Card.Body>
                        </Card>
                    ) : null}
                </>
            )}

            {/* ============================================================ */}
            {/* W7: Submitted confirmation */}
            {/* ============================================================ */}
            {step === "submitted" && (
                <Card>
                    <Card.Body className="tw-text-center tw-py-12">
                        <h5 className="tw-mb-4">Zgloszenie wyslane</h5>
                        <p className="tw-text-ps-text-secondary">
                            Twoj profil zostal wyslany do recenzji. Otrzymasz powiadomienie emailem o wynikach.
                        </p>
                        <Badge bg="info" className="tw-text-ps-lg">Wysłane</Badge>
                    </Card.Body>
                </Card>
            )}

            {/* ============================================================ */}
            {/* W6: Import modal */}
            {/* ============================================================ */}
            <ProfileImportModal
                show={showImportModal}
                onHide={() => setShowImportModal(false)}
                onImportDone={handleImportDone}
                importApi={importApi}
                title="Import profilu z CV (publiczny)"
            />
        </Container>
    );
}

// ---------------------------------------------------------------------------
// Draft display sub-components
// ---------------------------------------------------------------------------

function DraftExperiencesSection({ items }: { items: PublicProfileSubmissionDraftExperienceItem[] }) {
    return (
        <div className="tw-mb-6">
            <h6>Doswiadczenie ({items.length})</h6>
            {items.length === 0 ? (
                <p className="tw-text-ps-text-secondary tw-text-ps-sm">Brak pozycji.</p>
            ) : (
                <Table size="sm" bordered hover responsive className="tw-text-ps-sm tw-mb-0">
                    <thead>
                        <tr>
                            <th>Organizacja</th>
                            <th>Stanowisko</th>
                            <th>Okres</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {items.map((item) => (
                            <tr key={item.id}>
                                <td>{item.organizationName || "-"}</td>
                                <td>{item.positionName || "-"}</td>
                                <td>
                                    {item.dateFrom || "?"} - {item.isCurrent ? "obecnie" : item.dateTo || "?"}
                                </td>
                                <td>
                                    <Badge bg={itemStatusBadge(item.status)} className="tw-uppercase">
                                        {itemStatusLabel[item.status] || item.status}
                                    </Badge>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </Table>
            )}
        </div>
    );
}

function DraftEducationsSection({ items }: { items: PublicProfileSubmissionDraftEducationItem[] }) {
    return (
        <div className="tw-mb-6">
            <h6>Wyksztalcenie ({items.length})</h6>
            {items.length === 0 ? (
                <p className="tw-text-ps-text-secondary tw-text-ps-sm">Brak pozycji.</p>
            ) : (
                <Table size="sm" bordered hover responsive className="tw-text-ps-sm tw-mb-0">
                    <thead>
                        <tr>
                            <th>Uczelnia</th>
                            <th>Tytul</th>
                            <th>Kierunek</th>
                            <th>Okres</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {items.map((item) => (
                            <tr key={item.id}>
                                <td>{item.schoolName || "-"}</td>
                                <td>{item.degreeName || "-"}</td>
                                <td>{item.fieldOfStudy || "-"}</td>
                                <td>
                                    {item.dateFrom || "?"} - {item.dateTo || "?"}
                                </td>
                                <td>
                                    <Badge bg={itemStatusBadge(item.status)} className="tw-uppercase">
                                        {itemStatusLabel[item.status] || item.status}
                                    </Badge>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </Table>
            )}
        </div>
    );
}

function DraftSkillsSection({ items }: { items: PublicProfileSubmissionDraftSkillItem[] }) {
    return (
        <div className="tw-mb-6">
            <h6>Umiejetnosci ({items.length})</h6>
            {items.length === 0 ? (
                <p className="tw-text-ps-text-secondary tw-text-ps-sm">Brak pozycji.</p>
            ) : (
                <Table size="sm" bordered hover responsive className="tw-text-ps-sm tw-mb-0">
                    <thead>
                        <tr>
                            <th>Nazwa</th>
                            <th>Poziom</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {items.map((item) => (
                            <tr key={item.id}>
                                <td>{item.name || "-"}</td>
                                <td>{item.levelCode || "-"}</td>
                                <td>
                                    <Badge bg={itemStatusBadge(item.status)} className="tw-uppercase">
                                        {itemStatusLabel[item.status] || item.status}
                                    </Badge>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </Table>
            )}
        </div>
    );
}

function itemStatusBadge(status: string): string {
    switch (status) {
        case "PENDING":
            return "warning";
        case "ACCEPTED":
            return "success";
        case "REJECTED":
            return "danger";
        default:
            return "secondary";
    }
}

// ---------------------------------------------------------------------------
// Utility: strip id/status from draft items for PUT /draft payload
// ---------------------------------------------------------------------------

function stripDraftItemMeta<T extends { id: number; status: string }>(
    item: T,
): Omit<T, "id" | "status"> {
    const { id, status, ...rest } = item;
    return rest;
}
