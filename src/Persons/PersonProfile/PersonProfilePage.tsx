import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, Card, Container, Form } from "../../View/ui";
import { useParams } from "react-router-dom";
import {
    PersonProfileEducationV2Record,
    PersonProfileExperienceV2Record,
    PersonProfileSkillV2Record,
    PersonProfileV2Record,
} from "../../../Typings/bussinesTypes";
import { SpinnerBootstrap } from "../../View/Resultsets/CommonComponents";
import ToolsDate from "../../React/Tools/ToolsDate";
import FilterableTable from "../../View/Resultsets/FilterableTable/FilterableTable";
import { fetchPersonProfileV2 } from "../personsV2Helpers";
import { createEducationsRepository } from "./Education/EducationController";
import { createEducationAddNewModalButton, createEducationEditModalButton } from "./Education/EducationModalButtons";
import { createExperienceRepository } from "./Experience/ExperienceController";
import {
    createExperienceAddNewModalButton,
    createExperienceEditModalButton,
} from "./Experience/ExperienceModalButtons";
import { createProfileSkillsRepository } from "./ProfileSkills/ProfileSkillsController";
import {
    createProfileSkillAddNewModalButton,
    createProfileSkillEditModalButton,
} from "./ProfileSkills/ProfileSkillModalButtons";
import ProfileImportModal from "./Import/ProfileImportModal";
import {
    createSubmissionLink,
    searchSubmissions,
    getSubmissionDetails,
    reviewItem,
    isPersonPublicProfileSubmissionOfficeApiError,
    CreateLinkResponseDto,
    SubmissionSearchResultDto,
    SubmissionDetailsDto,
    SubmissionItemDto,
} from "./PublicProfileSubmission/personPublicProfileSubmissionReviewApi";

type PublicSubmissionProcessUiState = "PRE_START" | "ACTIVE" | "SUBMITTED" | "CLOSED";
type LinkDispatchStatus = NonNullable<CreateLinkResponseDto["lastDispatch"]>["status"];

function derivePublicSubmissionProcessUiState(
    submissions: SubmissionSearchResultDto[],
): PublicSubmissionProcessUiState {
    if (submissions.length === 0) return "PRE_START";

    if (submissions.some(s => s.status === "SUBMITTED")) return "SUBMITTED";
    if (submissions.some(s => s.status === "DRAFT")) return "ACTIVE";
    if (submissions.every(s => s.status === "CLOSED")) return "CLOSED";

    return "PRE_START";
}

function mapPublicSubmissionStateToBadgeVariant(state: PublicSubmissionProcessUiState): string {
    if (state === "SUBMITTED") return "success";
    if (state === "CLOSED") return "secondary";
    if (state === "ACTIVE") return "primary";
    return "secondary";
}

function mapPublicSubmissionStateToLabel(state: PublicSubmissionProcessUiState): string {
    if (state === "SUBMITTED") return "Wyslane";
    if (state === "CLOSED") return "Zamkniete";
    if (state === "ACTIVE") return "Aktywne";
    return "Nie zainicjowano";
}

function itemTypeBadgeVariant(itemType: SubmissionItemDto["itemType"]): string {
    if (itemType === "EXPERIENCE") return "primary";
    if (itemType === "EDUCATION") return "info";
    return "secondary";
}

function itemStatusBadgeVariant(itemStatus: SubmissionItemDto["itemStatus"]): string {
    if (itemStatus === "PENDING") return "warning";
    if (itemStatus === "ACCEPTED") return "success";
    return "danger";
}

function itemStatusLabel(itemStatus: SubmissionItemDto["itemStatus"]): string {
    if (itemStatus === "PENDING") return "Oczekuje";
    if (itemStatus === "ACCEPTED") return "Zaakceptowany";
    return "Odrzucony";
}

function renderItemPayloadSummary(item: SubmissionItemDto): string {
    const p = item.payload || {};
    if (item.itemType === "EXPERIENCE") {
        return [p.organizationName, p.positionName].filter(Boolean).join(" — ") || "Doswiadczenie";
    }
    if (item.itemType === "EDUCATION") {
        return [p.schoolName, p.degreeName, p.fieldOfStudy].filter(Boolean).join(" — ") || "Wyksztalcenie";
    }
    return [p.name, p.levelCode].filter(Boolean).join(" — ") || "Umiejetnosc";
}

function linkEventTypeLabel(eventType?: string | null): string {
    if (eventType === "LINK_SENT") return "Wyslano";
    if (eventType === "LINK_SEND_FAILED") return "Blad wysylki";
    return "Wygenerowano";
}

function dispatchAlertVariant(status?: LinkDispatchStatus): "info" | "success" | "warning" {
    if (status === "LINK_SENT") return "success";
    if (status === "LINK_SEND_FAILED") return "warning";
    return "info";
}

export function renderPersonProfileSkillNameCell(skill: PersonProfileSkillV2Record) {
    return (
        <div>
            <div>{skill._skill?.name || `Skill #${skill.skillId}`}</div>
            {skill._skill?.description && <div className="tw-text-ps-text-secondary tw-text-ps-sm">{skill._skill.description}</div>}
        </div>
    );
}

export default function PersonProfilePage() {
    const { id } = useParams();
    const personId = parseInt(id || "0");
    return <PersonProfile key={personId} personId={personId} />;
}

function PersonProfile({ personId }: { personId: number }) {

    const [profile, setProfile] = useState<PersonProfileV2Record | null>(null);
    const [profileLoading, setProfileLoading] = useState(true);

    const [skills, setSkills] = useState<PersonProfileSkillV2Record[] | undefined>(undefined);
    const [educations, setEducations] = useState<PersonProfileEducationV2Record[] | undefined>(undefined);
    const [experiences, setExperiences] = useState<PersonProfileExperienceV2Record[] | undefined>(undefined);
    const [submissions, setSubmissions] = useState<SubmissionSearchResultDto[]>([]);
    const [activeSubmission, setActiveSubmission] = useState<SubmissionDetailsDto | null>(null);
    const [publicReviewLoading, setPublicReviewLoading] = useState(true);
    const [publicReviewError, setPublicReviewError] = useState<string | null>(null);
    const [publicSubmissionInitLoading, setPublicSubmissionInitLoading] = useState(false);
    const [publicSubmissionInitError, setPublicSubmissionInitError] = useState<string | null>(null);
    const [createdLinkUrl, setCreatedLinkUrl] = useState<string | null>(null);
    const [linkRecipientEmail, setLinkRecipientEmail] = useState("");
    const [linkSendNow, setLinkSendNow] = useState(false);
    const [linkDispatch, setLinkDispatch] = useState<CreateLinkResponseDto["lastDispatch"] | null>(null);
    const [reviewingItemId, setReviewingItemId] = useState<number | null>(null);
    const [tableExternalUpdate, setTableExternalUpdate] = useState(0);

    const educationsRepo = useMemo(() => createEducationsRepository(personId), [personId]);
    const experienceRepo = useMemo(() => createExperienceRepository(personId), [personId]);
    const skillsRepo = useMemo(() => createProfileSkillsRepository(personId), [personId]);

    useEffect(() => {
        let cancelled = false;
        setProfileLoading(true);
        fetchPersonProfileV2(personId)
            .then((result) => {
                if (!cancelled) setProfile(result);
            })
            .finally(() => {
                if (!cancelled) setProfileLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [personId]);

    useEffect(() => {
        async function fetchSkills() {
            await skillsRepo.loadItemsFromServerPOST([]);
            setSkills([...skillsRepo.items]);
        }
        fetchSkills();
    }, [skillsRepo]);

    useEffect(() => {
        async function fetchEducations() {
            await educationsRepo.loadItemsFromServerPOST([]);
            setEducations([...educationsRepo.items]);
        }
        fetchEducations();
    }, [educationsRepo]);

    useEffect(() => {
        async function fetchExperiences() {
            await experienceRepo.loadItemsFromServerPOST([]);
            setExperiences([...experienceRepo.items]);
        }
        fetchExperiences();
    }, [experienceRepo]);

    const loadSubmissions = useCallback(async () => {
        setPublicReviewLoading(true);
        setPublicReviewError(null);
        try {
            const results = await searchSubmissions(personId);
            setSubmissions(results);
            // Auto-load details for the most recent SUBMITTED submission
            const submitted = results.find(s => s.status === "SUBMITTED");
            if (submitted) {
                const details = await getSubmissionDetails(personId, submitted.id);
                setActiveSubmission(details);
            } else {
                setActiveSubmission(null);
            }
        } catch (error) {
            if (isPersonPublicProfileSubmissionOfficeApiError(error)) {
                setPublicReviewError(`Nie udalo sie pobrac stanu procesu: ${error.message}`);
            } else {
                setPublicReviewError("Nie udalo sie pobrac stanu procesu aktualizacji doswiadczenia.");
            }
            setSubmissions([]);
            setActiveSubmission(null);
        } finally {
            setPublicReviewLoading(false);
        }
    }, [personId]);

    useEffect(() => {
        loadSubmissions();
    }, [loadSubmissions]);

    useEffect(() => {
        document.title = `Profil osoby #${personId}`;
    }, [personId]);

    const [showImportModal, setShowImportModal] = useState(false);
    const processState = derivePublicSubmissionProcessUiState(submissions);
    const latestSubmissionLinkMeta = useMemo(() => {
        if (submissions.length === 0) return null;
        return submissions[0] || null;
    }, [submissions]);

    const handleCreateLink = useCallback(async () => {
        setPublicSubmissionInitError(null);
        setPublicSubmissionInitLoading(true);
        setCreatedLinkUrl(null);
        setLinkDispatch(null);
        try {
            const normalizedRecipientEmail = linkRecipientEmail.trim();
            const linkResponse = await createSubmissionLink(personId, {
                recipientEmail: normalizedRecipientEmail ? normalizedRecipientEmail : undefined,
                sendNow: linkSendNow,
            });
            setCreatedLinkUrl(linkResponse.copyLink?.url || null);
            setLinkDispatch(linkResponse.lastDispatch || null);
            await loadSubmissions();
        } catch (error) {
            if (isPersonPublicProfileSubmissionOfficeApiError(error)) {
                setPublicSubmissionInitError(`Nie udalo sie wygenerowac linku: ${error.message}`);
            } else {
                setPublicSubmissionInitError("Nie udalo sie wygenerowac linku aktualizacji doswiadczenia.");
            }
        } finally {
            setPublicSubmissionInitLoading(false);
        }
    }, [linkRecipientEmail, linkSendNow, loadSubmissions, personId]);

    const refreshTables = useCallback(async () => {
        await Promise.all([
            skillsRepo.loadItemsFromServerPOST([]),
            educationsRepo.loadItemsFromServerPOST([]),
            experienceRepo.loadItemsFromServerPOST([]),
        ]);
        setSkills([...skillsRepo.items]);
        setEducations([...educationsRepo.items]);
        setExperiences([...experienceRepo.items]);
        setTableExternalUpdate(prev => prev + 1);
    }, [skillsRepo, educationsRepo, experienceRepo]);

    const handleReviewItem = useCallback(async (itemId: number, decision: "ACCEPT" | "REJECT") => {
        if (!activeSubmission) return;
        const rejectComment =
            decision === "REJECT"
                ? (window.prompt("Podaj komentarz dla odrzucenia (wymagany):", "") || "").trim()
                : undefined;
        if (decision === "REJECT" && !rejectComment) {
            setPublicReviewError("Komentarz jest wymagany dla decyzji Odrzuc.");
            return;
        }
        setReviewingItemId(itemId);
        try {
            const result = await reviewItem(personId, activeSubmission.id, itemId, decision, rejectComment);

            if (result.autoClosed) {
                // Submission closed — reload full list, clear review panel
                await loadSubmissions();
            } else {
                // Reload only the details of the current submission
                const details = await getSubmissionDetails(personId, activeSubmission.id);
                setActiveSubmission(details);
            }

            // On ACCEPT the item was saved to the person's profile — refresh tables
            if (decision === "ACCEPT") await refreshTables();
        } catch (error) {
            if (isPersonPublicProfileSubmissionOfficeApiError(error)) {
                if (error.domainCode === "ITEM_ALREADY_RESOLVED") {
                    // Another reviewer already decided — silently refresh
                    const details = await getSubmissionDetails(personId, activeSubmission.id);
                    setActiveSubmission(details);
                } else {
                    setPublicReviewError(`Blad recenzji: ${error.domainCode}`);
                }
            } else {
                setPublicReviewError("Nie udalo sie wykonac recenzji.");
            }
        } finally {
            setReviewingItemId(null);
        }
    }, [activeSubmission, personId, loadSubmissions, refreshTables]);

    const EducationAddButton = useMemo(() => createEducationAddNewModalButton(educationsRepo), [educationsRepo]);
    const EducationEditButton = useMemo(() => createEducationEditModalButton(educationsRepo), [educationsRepo]);
    const ExperienceAddButton = useMemo(() => createExperienceAddNewModalButton(experienceRepo), [experienceRepo]);
    const ExperienceEditButton = useMemo(() => createExperienceEditModalButton(experienceRepo), [experienceRepo]);
    const SkillAddButton = useMemo(() => createProfileSkillAddNewModalButton(skillsRepo), [skillsRepo]);
    const SkillEditButton = useMemo(() => createProfileSkillEditModalButton(skillsRepo), [skillsRepo]);

    function renderSkillLevel(skill: PersonProfileSkillV2Record) {
        return <>{skill.levelCode || "-"}</>;
    }

    function renderSkillYears(skill: PersonProfileSkillV2Record) {
        return <>{skill.yearsOfExperience != null ? `${skill.yearsOfExperience}` : "-"}</>;
    }

    return (
        <Container>
            <div className="tw-flex tw-justify-end tw-mb-4">
                <Button variant="outline-secondary" onClick={() => setShowImportModal(true)}>
                    Importuj z CV
                </Button>
            </div>

            <ProfileImportModal
                personId={personId}
                show={showImportModal}
                onHide={() => setShowImportModal(false)}
                onImportDone={refreshTables}
            />

            <Card className="tw-mb-6">
                <Card.Body>
                    <div className="tw-flex tw-justify-between tw-items-center tw-mb-2">
                        <h5 className="tw-mb-0">Aktualizacja doswiadczenia</h5>
                        <div className="tw-flex tw-gap-2">
                            {processState !== "SUBMITTED" && (
                                <Button
                                    variant={processState === "CLOSED" ? "outline-primary" : "primary"}
                                    size="sm"
                                    onClick={handleCreateLink}
                                    disabled={publicSubmissionInitLoading}
                                >
                                    {publicSubmissionInitLoading
                                        ? "Generowanie..."
                                        : processState === "CLOSED"
                                          ? "Wygeneruj nowy link"
                                          : processState === "PRE_START"
                                            ? "Inicjuj proces"
                                            : "Wygeneruj / wyslij ponownie"}
                                </Button>
                            )}
                            <Button
                                variant="outline-secondary"
                                size="sm"
                                onClick={loadSubmissions}
                                disabled={publicReviewLoading}
                            >
                                Odswiez
                            </Button>
                        </div>
                    </div>
                    {processState !== "SUBMITTED" && (
                        <div className="tw-mb-2">
                            <div className="ui-row ui-g-2 tw-items-end">
                                <div className="ui-col-md-7">
                                    <Form.Label className="tw-text-ps-sm tw-text-ps-text-secondary tw-mb-1">Email odbiorcy (opcjonalnie)</Form.Label>
                                    <Form.Control
                                        size="sm"
                                        type="email"
                                        placeholder="user@example.com"
                                        value={linkRecipientEmail}
                                        onChange={(e) => setLinkRecipientEmail(e.target.value)}
                                        disabled={publicSubmissionInitLoading}
                                    />
                                </div>
                                <div className="ui-col-md-5">
                                    <Form.Check
                                        id="send-now-check"
                                        className="tw-mt-6"
                                        type="checkbox"
                                        label="Wyslij email od razu (sendNow)"
                                        checked={linkSendNow}
                                        onChange={(e) => setLinkSendNow(e.currentTarget.checked)}
                                        disabled={publicSubmissionInitLoading}
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    {publicReviewError && (
                        <Alert variant="warning" className="tw-mb-2" dismissible onClose={() => setPublicReviewError(null)}>
                            {publicReviewError}
                        </Alert>
                    )}
                    {publicSubmissionInitError && (
                        <Alert variant="danger" className="tw-mb-2" dismissible onClose={() => setPublicSubmissionInitError(null)}>
                            {publicSubmissionInitError}
                        </Alert>
                    )}

                    {publicReviewLoading ? (
                        <div className="tw-text-ps-text-secondary tw-text-ps-sm">Ladowanie stanu procesu...</div>
                    ) : (
                        <>
                            <div className="tw-mb-2">
                                <Badge bg={mapPublicSubmissionStateToBadgeVariant(processState)}>
                                    {mapPublicSubmissionStateToLabel(processState)}
                                </Badge>
                                {submissions.length > 0 && <span className="tw-text-ps-text-secondary tw-text-ps-sm tw-ml-2">(aktywny proces)</span>}
                            </div>

                            {processState === "PRE_START" && (
                                <Alert variant="secondary" className="tw-mb-0">
                                    Proces aktualizacji doswiadczenia nie zostal jeszcze zainicjowany. Uzyj przycisku
                                    "Inicjuj proces", aby wygenerowac link i token dla kandydata.
                                </Alert>
                            )}

                            {createdLinkUrl && (
                                <Alert variant="info" className="tw-mt-2" dismissible onClose={() => setCreatedLinkUrl(null)}>
                                    <div className="tw-font-ps-bold tw-mb-1">Link wygenerowany:</div>
                                    <a href={createdLinkUrl} target="_blank" rel="noreferrer" className="[overflow-wrap:anywhere]">
                                        {createdLinkUrl}
                                    </a>
                                </Alert>
                            )}
                            {linkDispatch && (
                                <Alert
                                    variant={dispatchAlertVariant(linkDispatch.status)}
                                    className="tw-mt-2"
                                    dismissible
                                    onClose={() => setLinkDispatch(null)}
                                >
                                    <div className="tw-font-ps-bold tw-mb-1">Wynik akcji linkowej</div>
                                    <div>Status dispatch: {linkDispatch.status}</div>
                                    {linkDispatch.recipientEmail && <div>Odbiorca: {linkDispatch.recipientEmail}</div>}
                                    {linkDispatch.eventAt && <div>Czas zdarzenia: {linkDispatch.eventAt}</div>}
                                </Alert>
                            )}

                            {processState === "ACTIVE" && (
                                <div className="tw-text-ps-sm tw-text-ps-text-secondary tw-mt-2">
                                    Kolejny krok: kandydat wypelnia publiczny formularz i wysyla profil do recenzji.
                                </div>
                            )}

                            {processState === "CLOSED" && submissions.length > 0 && (
                                <div className="tw-text-ps-sm tw-text-ps-text-secondary tw-mt-2">
                                    Proces zamkniety. Mozesz wygenerowac nowy link.
                                </div>
                            )}
                            {latestSubmissionLinkMeta && (
                                <Card className="tw-mt-2">
                                    <Card.Body className="tw-py-2">
                                        <div className="tw-text-ps-sm tw-font-ps-bold tw-mb-1">Stan ostatniej wysylki i linku</div>
                                        {latestSubmissionLinkMeta.copyLink?.url && (
                                            <div className="tw-text-ps-sm">
                                                copyLink: {latestSubmissionLinkMeta.copyLink.url}
                                            </div>
                                        )}
                                        {latestSubmissionLinkMeta.copyLink?.expiresAt && (
                                            <div className="tw-text-ps-sm">expiresAt: {latestSubmissionLinkMeta.copyLink.expiresAt}</div>
                                        )}
                                        {latestSubmissionLinkMeta.lastDispatch?.recipientEmail && (
                                            <div className="tw-text-ps-sm">
                                                recipientEmail: {latestSubmissionLinkMeta.lastDispatch.recipientEmail}
                                            </div>
                                        )}
                                        {latestSubmissionLinkMeta.lastDispatch?.eventAt && (
                                            <div className="tw-text-ps-sm">eventAt: {latestSubmissionLinkMeta.lastDispatch.eventAt}</div>
                                        )}
                                        {latestSubmissionLinkMeta.lastDispatch?.status && (
                                            <div className="tw-text-ps-sm">
                                                status: {latestSubmissionLinkMeta.lastDispatch.status} ({linkEventTypeLabel(latestSubmissionLinkMeta.lastDispatch.status)})
                                            </div>
                                        )}
                                    </Card.Body>
                                </Card>
                            )}

                            {activeSubmission && activeSubmission.items.length > 0 && (
                                <Card className="tw-mt-4">
                                    <Card.Body>
                                        <h6>Rekordy do recenzji (zgloszenie #{activeSubmission.id})</h6>
                                        {activeSubmission.items.every(i => i.itemStatus !== "PENDING") && (
                                            <Alert variant="success" className="tw-mb-2 tw-py-1 tw-text-ps-sm">
                                                Wszystkie pozycje zostaly zarecenzowane — zgloszenie zamkniete.
                                            </Alert>
                                        )}
                                        {activeSubmission.items.map(item => (
                                            <div key={item.id} className="tw-flex tw-items-center tw-justify-between tw-border-0 tw-border-b-ps tw-border-solid tw-border-ps-border tw-py-2">
                                                <div>
                                                    <Badge bg={itemTypeBadgeVariant(item.itemType)} className="tw-mr-2">
                                                        {item.itemType}
                                                    </Badge>
                                                    <span>{renderItemPayloadSummary(item)}</span>
                                                    <Badge bg={itemStatusBadgeVariant(item.itemStatus)} className="tw-ml-2">
                                                        {itemStatusLabel(item.itemStatus)}
                                                    </Badge>
                                                </div>
                                                {item.itemStatus === "PENDING" && (
                                                    <div className="tw-flex tw-gap-1">
                                                        <Button
                                                            size="sm"
                                                            variant="success"
                                                            onClick={() => handleReviewItem(item.id, "ACCEPT")}
                                                            disabled={reviewingItemId === item.id}
                                                        >
                                                            {reviewingItemId === item.id ? "..." : "Akceptuj"}
                                                        </Button>
                                                        <Button
                                                            size="sm"
                                                            variant="outline-danger"
                                                            onClick={() => handleReviewItem(item.id, "REJECT")}
                                                            disabled={reviewingItemId === item.id}
                                                        >
                                                            {reviewingItemId === item.id ? "..." : "Odrzuc"}
                                                        </Button>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </Card.Body>
                                </Card>
                            )}
                        </>
                    )}
                </Card.Body>
            </Card>

            {profileLoading ? (
                <div className="tw-text-center tw-py-4">
                    <SpinnerBootstrap />
                </div>
            ) : profile ? (
                <div className="tw-mb-6">
                    {profile.headline && <h4 className="tw-mb-1">{profile.headline}</h4>}
                    {profile.summary && <p className="tw-text-ps-text-secondary">{profile.summary}</p>}
                </div>
            ) : (
                <p className="tw-text-ps-text-secondary">Brak profilu dla osoby #{personId}</p>
            )}

            <h5>Specjalizacje</h5>
            {skills ? (
                <FilterableTable<PersonProfileSkillV2Record>
                    id={`person_${personId}_skills`}
                    repository={skillsRepo}
                    initialObjects={skills}
                    tableStructure={[
                        { header: "Specjalizacja", renderTdBody: renderPersonProfileSkillNameCell, colMd: 6 },
                        { header: "Poziom", renderTdBody: renderSkillLevel, colMd: 3 },
                        { header: "Lata doswiadczenia", renderTdBody: renderSkillYears, colMd: 3 },
                    ]}
                    AddNewButtonComponents={[SkillAddButton]}
                    EditButtonComponent={SkillEditButton}
                    isDeletable={true}
                    showTableHeader={false}
                    externalUpdate={tableExternalUpdate}
                />
            ) : (
                <div className="tw-text-center tw-py-4">
                    <SpinnerBootstrap />
                </div>
            )}

            <h5 className="tw-mt-6">Wyksztalcenie</h5>
            {educations ? (
                <FilterableTable<PersonProfileEducationV2Record>
                    id={`person_${personId}_educations`}
                    repository={educationsRepo}
                    initialObjects={educations}
                    tableStructure={[
                        { header: "Szkola/Uczelnia", objectAttributeToShow: "schoolName", colMd: 3 },
                        { header: "Tytul/Stopien", objectAttributeToShow: "degreeName", colMd: 3 },
                        { header: "Kierunek", objectAttributeToShow: "fieldOfStudy", colMd: 3 },
                        {
                            header: "Od",
                            renderTdBody: (e: PersonProfileEducationV2Record) => (
                                <>{e.dateFrom ? ToolsDate.dateISOToDMY(e.dateFrom) : "-"}</>
                            ),
                            colMd: 1,
                        },
                        {
                            header: "Do",
                            renderTdBody: (e: PersonProfileEducationV2Record) => (
                                <>{e.dateTo ? ToolsDate.dateISOToDMY(e.dateTo) : "-"}</>
                            ),
                            colMd: 1,
                        },
                    ]}
                    AddNewButtonComponents={[EducationAddButton]}
                    EditButtonComponent={EducationEditButton}
                    isDeletable={true}
                    showTableHeader={false}
                    externalUpdate={tableExternalUpdate}
                />
            ) : (
                <div className="tw-text-center tw-py-4">
                    <SpinnerBootstrap />
                </div>
            )}

            <h5 className="tw-mt-6">Doswiadczenie</h5>
            {experiences ? (
                <FilterableTable<PersonProfileExperienceV2Record>
                    id={`person_${personId}_experiences`}
                    repository={experienceRepo}
                    initialObjects={experiences}
                    tableStructure={[
                        { header: "Organizacja", objectAttributeToShow: "organizationName", colMd: 4 },
                        { header: "Stanowisko", objectAttributeToShow: "positionName", colMd: 4 },
                        {
                            header: "Od",
                            renderTdBody: (e: PersonProfileExperienceV2Record) => (
                                <>{e.dateFrom ? ToolsDate.dateISOToDMY(e.dateFrom) : "-"}</>
                            ),
                            colMd: 2,
                        },
                        {
                            header: "Do",
                            renderTdBody: (e: PersonProfileExperienceV2Record) => (
                                <>{e.dateTo ? ToolsDate.dateISOToDMY(e.dateTo) : "-"}</>
                            ),
                            colMd: 2,
                        },
                    ]}
                    AddNewButtonComponents={[ExperienceAddButton]}
                    EditButtonComponent={ExperienceEditButton}
                    isDeletable={true}
                    showTableHeader={false}
                    externalUpdate={tableExternalUpdate}
                />
            ) : (
                <div className="tw-text-center tw-py-4">
                    <SpinnerBootstrap />
                </div>
            )}
        </Container>
    );
}
