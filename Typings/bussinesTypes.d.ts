import { number } from "yup";
import MainSetup from "../src/React/MainSetupReact";

export type SystemRoleName =
    | "ADMIN"
    | "ENVI_MANAGER"
    | "ENVI_EMPLOYEE"
    | "ENVI_COOPERATOR"
    | "EXTERNAL_USER"
    | "CONTRACT_WORKER"
    | "CLIENT";

export type SystemRole = {
    id: number;
    systemName: SystemRoleName;
    description: string;
};

export interface User {
    /** Stable Person identity from authenticated backend session; never an SSO-provider namespace. */
    id?: number;
    enviId?: number;
    microsoftId?: string;
    googleId: string;
    picture: string;
    systemEmail: string;
    systemRoleId: number;
    systemRoleName: SystemRoleName;
    userName: string;
}

export interface ErrorServerResponse {
    errorMessage: string;
    status: number;
}

export interface RepositoryDataItem {
    id: number;
    _gdFolderUrl?: string;
    _documentOpenUrl?: string;
    /** właściciele zadań w poddrzewie — lista osób w oknie "Spis spraw" przy kontrakcie */
    _taskOwners?: PersonData[];
}

export interface ProjectData extends RepositoryDataItem {
    ourId: string;
    name: string;
    alias: string;
    comment: string;
    ourId: string;
    status: string;
    lettersGdFolderId?: string;
    startDate?: string;
    endDate?: string;
    gdFolderId?: string;
    _gdFolderUrl?: string;
    _ourId_Alias: string;
    financialComment?: string;
    totalValue?: string | number;
    qualifiedValue?: string | number;
    dotationValue?: string | number;
    /** numer umowy o dofinansowanie (opcjonalny) */
    fundingAgreementNumber?: string | null;
    /** program (opcjonalny) */
    program?: string | null;
    gdFolderId: string | undefined;
    _lastUpdated?: string;
    _engineers?: EntityData[];
    _employers?: EntityData[];
}

export interface Contract extends RepositoryDataItem {
    name: string;
    number: string;
    alias: string;
    comment: string;
    startDate?: string;
    endDate?: string;
    guaranteeEndDate?: string;
    /** Koniec rękojmi za wady — instytucja ustawowa, odrębna od gwarancji. Nieobowiązkowy:
     *  brak znaczy „termin nieustalony", nie „brak rękojmi". Jawny `null` czyści pole. */
    warrantyEndDate?: string | null;
    /** Koniec Okresu Zgłaszania Wad (FIDIC DNP). Formularz pokazuje to pole wyłącznie dla umów
     *  na roboty typu Żółty i Czerwony; baza reguły nie wymusza (migracja 009 w PS-nodeJS). */
    defectsNotificationEndDate?: string | null;
    _project: ProjectData;
    projectOurId?: string;
    /** Pokój Google Chat kontraktu ENVI (`ChatSpaces.Id`). Brak/null = kontrakt bez pokoju. */
    chatSpaceId?: number | null;
    status: string;
    gdFolderId?: string;
    meetingProtocolsGdFolderId?: string;
    _type: ContractType;
    value?: string | number;
    _remainingNotScheduledValue?: string | number;
    _remainingNotIssuedValue?: string | number;
    _folderName?: string;
    _gdFolderUrl?: string;
    _ourIdOrNumber_Alias?: string;
    _ourIdOrNumber_Name?: string;
    _lastUpdated?: string;
    _contractors?: EntityData[];
    /** Lider konsorcjum: Id podmiotu z `_contractors`. Kontrakt API-owy jest własnością
     *  backendu (`PS-nodeJS/src/types/types.d.ts`) — znacznik mieszka na wierszu powiązania
     *  kontrakt-podmiot, nie na kontrakcie, stąd prefiks `_`. `null`/brak = kontrakt bez
     *  wskazanego lidera; to stan normalny, nie brak danych. */
    _leaderEntityId?: number | null;
    _engineers?: EntityData[];
    _employers?: EntityData[];
    _contractRanges?: ContractRangeData[];
    _contractRangesNames?: string[];
    _contractRangesPerContract?: any[];
    lettersShortcutsInSubfolder?: boolean;
    approvedDocumentation?: boolean;
    /** „Objęta synchronizacją" (WYK, `Contracts.FidmanSyncEnabled`) — zgoda na wysyłkę tej
     *  umowy do FIDmana. Zapisywalne, więc BEZ prefiksu `_`; nie mylić z `_isFidmanIntegrated`
     *  niżej, które mówi o fakcie dokonanym („umowa JUŻ tam jest"), nie o zgodzie na wysyłkę.
     *  Brak = serwer nie wybrał tej kolumny; zapis nieniosący pola nie kasuje wartości w bazie. */
    fidmanSyncEnabled?: boolean;
    /** Metoda rozliczenia robót (RZL pack): 'LUMP_SUM' = ryczałt, 'MEASUREMENT' = obmiar.
     *  `null`/brak = jeszcze nie wpisano, nie jest trzecim stanem domenowym. Oś niezależna
     *  od `_type` (tryb FIDIC) — patrz 40_wiki/firma/technologie/plakietka-typu-kontraktu-akcent. */
    settlementMethod?: 'LUMP_SUM' | 'MEASUREMENT' | null;
    /** Stan integracji z FIDmanem, liczony po stronie API z `Contracts.FidmanContractId`.
     *  `undefined` = typ umowy w ogóle nie podlega synchronizacji — wtedy lista NIE rysuje
     *  plakietki. `false` = mógłby być zintegrowany, ale nie jest. Tylko do odczytu. */
    _isFidmanIntegrated?: boolean;
    /** Kontrola „czy wgrano umowę na Dysk". `true` = sprawdzono i brakuje, `false` = sprawdzono
     *  i jest, `undefined` = NIE sprawdzano (umowa bez sprawy „umowa", czyli starsza struktura
     *  folderów, albo kontrola tam nie dotarła). Plakietkę rysujemy WYŁĄCZNIE przy `true`. */
    _isContractDocumentMissing?: boolean;
    /** Kiedy kontrola ostatnio to ustaliła. Bez tej daty flaga nie mówi, czy opisuje dzisiejszy
     *  stan, i nie tłumaczy, dlaczego świeżo wgrana umowa nadal jest oznaczona. */
    _contractDocumentCheckedAt?: string;
    /** Folder, w którym umowa ma leżeć — plakietka braku jest odnośnikiem prowadzącym tam. */
    _contractDocumentFolderUrl?: string;
}

export interface OurContract extends Contract {
    _admin?: PersonData;
    _manager?: PersonData;
    ourId: string;
    _ourType: string;
    _admin?: PersonData;
    _city?: CityData;
    /** Nabywca FV (JST — gmina), opcjonalny. Jawny `null` czyści pole. */
    _invoiceBuyer?: EntityData | null;
    invoiceBuyerEntityId?: number | null;
}

export interface OtherContract extends Contract {
    _contractors?: EntityData[];
    _ourContract?: OurContract;
    /** Oznaczenie naszego kontraktu nadrzędnego, wyprowadzane przez model z `_ourContract.ourId`
     *  (kolumna Contracts.OurIdRelated). Puste przy naszych kontraktach. */
    ourIdRelated?: string;
    materialCardsGdFolderId?: string;
}

export interface ContractsSettlementData {
    id: number;
    ourId: string;
    value: number;
    totalIssuedValue: number;
    totalRegisteredValue: number;
    remainingRegisteredValue: number;
    remainingIssuedValue: number;
}

export interface ContractRangeData {
    id: number;
    name: string;
    description: string;
}

export interface MilestoneData extends RepositoryDataItem {
    name: string;
    number?: number;
    description?: string;
    status?: string;
    _dates: MilestoneDateData[];
    gdFolderId?: string;
    _type: MilestoneType;
    _contract?: OurContract | OtherContract;
    _offer?: OurOffer | ExternalOffer;
    contractId?: number;
    offerId?: number;
    _FolderNumber_TypeName_Name?: string;
    _folderNumber?: string;
    _folderName?: string;
    _gdFolderUrl?: string;
}

export interface MilestoneDateData {
    id: number;
    milestoneId: number;
    startDate: string;
    endDate: string;
    description?: string | null;
    _milestone?: MilestoneData;
    lastUpdated: string;
}

export interface Case extends RepositoryDataItem {
    name?: string | null;
    number?: number;
    description?: string;
    status?: string;
    gdFolderId?: string;
    parentCaseId?: number;
    _parent: MilestoneData;
    _parentCase?: Case;
    _type: CaseType;
    _folderName?: string;
    _displayNumber?: string;
    _gdFolderUrl?: string;
    _typeFolderNumber_TypeName_Number_Name?: string;
    _risk?: any;
    _processesInstances?: any[];
}

export interface Task extends RepositoryDataItem {
    name: string;
    description?: string;
    deadline?: string | Date | null;
    _parent: Case;
    _lastUpdated?: string;
    status: string;
    estimatedHours?: number | null;
    hoursMon?: number | null;
    hoursTue?: number | null;
    hoursWed?: number | null;
    hoursThu?: number | null;
    hoursFri?: number | null;
    ownerId?: number | null;
    _owner?: PersonData;
}

export interface ScrumboardContractStatus {
    contractId: number;
    discussed: boolean;
    discussedAt?: string | null;
    discussedByPersonId?: number | null;
}

export interface ScrumboardPlanningEntry {
    id?: number;
    personId: number;
    workingDays: number;
    hoursPerDay: number;
    planningMeetingHours: number;
    retroMeetingHours: number;
    extraMeetingsHours: number;
    _hoursAvailable?: number;
    _person?: { id: number; name?: string; surname?: string; _alias?: string };
}

export interface ScrumboardPersonSummary {
    personId: number;
    personName: string;
    personAlias: string;
    available: number;
    assigned: number;
    mon: number;
    tue: number;
    wed: number;
    thu: number;
    fri: number;
    meetings: number;
    total: number;
    remaining: number;
}

export interface ScrumboardAbsenceType {
    id: number;
    name: string;
    color: string;
    countsAgainstLimit: boolean;
    countsAsCare: boolean;
    countsAsHoliday: boolean;
    /** Czy ten typ wolno wpisać na część dnia (godziny od-do), a nie tylko na całe dni. */
    allowsPartialDay: boolean;
}

export interface ScrumboardAbsence {
    id: number;
    personId: number;
    typeId: number;
    dateFrom: string; // 'YYYY-MM-DD'
    dateTo: string; // 'YYYY-MM-DD'
    /** 'HH:MM' albo null. Oba puste = cały dzień; wypełnione = część jednego dnia. */
    startTime?: string | null;
    endTime?: string | null;
    /** Liczba dni roboczych; ułamek dla części dnia (8 h = 1 dzień). */
    workingDaysCount: number;
    note?: string | null;
    createdByPersonId?: number | null;
    _typeName?: string;
    _typeColor?: string;
    _countsAgainstLimit?: boolean;
    _countsAsHoliday?: boolean;
}

export interface ScrumboardVacationRow {
    personId: number;
    personName: string;
    personAlias: string;
    limitDays: number;
    carryoverDays: number;
    usedDays: number;
    remainingDays: number;
    careDays: number;
    careUsedDays: number;
    careRemainingDays: number;
    holidayDays: number;
    holidayUsedDays: number;
    holidayRemainingDays: number;
    absences: ScrumboardAbsence[];
}

export interface ScrumboardVacationsData {
    year: number;
    types: ScrumboardAbsenceType[];
    rows: ScrumboardVacationRow[];
}

export interface ScrumboardVacationWeekCount {
    personId: number;
    prev: number;
    current: number;
    next: number;
}

export interface ContractType extends RepositoryDataItem {
    name: string;
    description?: string;
    isOur: boolean;
    status?: string;
}

/* --- Drzewo struktury umowy (GET /contractTemplatesTree) ---------------------
   Pozycją drzewa jest TYP (kamienia / sprawy), nie szablon. Szablon dostarcza
   nazwę i opis, jeśli istnieje; isCheckedByDefault mówi, co powstaje dziś
   automatycznie (IsDefault ORAZ istniejący szablon) i steruje zaznaczeniem
   startowym. Regułę liczy serwer - nie duplikować jej w komponencie. */

export type OptionalContractFolderKey = "MEETING_PROTOCOLS" | "MATERIAL_CARDS";

export interface CaseTypeTreeNode {
    caseTypeId: number;
    folderNumber: string;
    typeName: string;
    templateName: string;
    isUniquePerMilestone: boolean;
    hasTemplate: boolean;
    isDefault: boolean;
    isCheckedByDefault: boolean;
}

export interface MilestoneTypeTreeNode {
    milestoneTypeId: number;
    folderNumber: string;
    typeName: string;
    templateName: string;
    isUniquePerContract: boolean;
    hasTemplate: boolean;
    isDefault: boolean;
    isCheckedByDefault: boolean;
    caseTypes: CaseTypeTreeNode[];
}

export interface OptionalFolderNode {
    key: OptionalContractFolderKey;
    name: string;
    isDefault: boolean;
}

export interface ContractTemplatesTree {
    milestoneTypes: MilestoneTypeTreeNode[];
    optionalFolders: OptionalFolderNode[];
}

/** Wybór wysyłany w POST /contractReact jako _milestonesSelection */
export interface OwnMilestoneSelectionItem {
    mode?: "own";
    milestoneTypeId: number;
    caseTypeIds: number[];
}

export interface SharedMilestoneSelectionItem {
    mode: "shared";
    milestoneTypeId: 5;
    milestoneId: number;
    expectedRevision: string;
}

export type MilestoneSelectionItem = OwnMilestoneSelectionItem | SharedMilestoneSelectionItem;

export interface MilestoneType extends RepositoryDataItem {
    name: string;
    description: string;
    isInScrumByDefault: boolean;
    isUniquePerContract: boolean;
    _isDefault: boolean;
    _contractType: ContractType;
    _folderNumber_MilestoneTypeName: string;
    _folderNumber: string;
}

export interface CaseType extends RepositoryDataItem {
    name: string;
    description: string;
    folderNumber: string;
    _folderName: string;
    isDefault: boolean;
    isUniquePerMilestone: boolean;
    isSubCaseOnly?: boolean;
    _allowsSubCases?: boolean;
    _allowedSubCaseTypeIds?: number[];
    _milestoneType: MilestoneType;
    gdFolderId?: string;
    _gdFolderUrl?: string;
}

export interface GenericDocument extends RepositoryDataItem {
    description?: string;
    creationDate?: string;
    _documentOpenUrl?: string;
    gdDocumentId?: string | null;
    _gdFolderUrl?: string;
    gdFolderId?: string | null;
    _lastUpdated?: string;
    _entitiesMain?: EntityData[];
    _entitiesCc?: EntityData[];
    letterFilesCount?: number;
    _editor?: PersonData;
    _fileOrFolderChanged?: boolean;
    editorId?: number;
    _canUserChangeFileOrFolder?: boolean;
    _documentEditUrl?: string;
}

export interface Letter extends GenericDocument {
    draftCount?: number;
    number?: string | number;
    registrationDate?: string;
    _editor: PersonData;
    _cases: Case[];
    status: string;
    _lastEvent?: LetterEvent | null;
    relatedLetterNumber?: string;
    responseDueDate?: string;
    responseIKNumber?: string;
    addedToApprovedDocumentation?: boolean;
    /** Czy pismo założył agent. Liczone ze zdarzenia utworzenia (CREATED), nie z autora
     *  wiersza ani z ostatniego zdarzenia — autorstwo przechodzi na człowieka przy
     *  zatwierdzeniu, a fakt „ten wpis założył agent” ma zostać na zawsze. */
    _isCreatedByAgent?: boolean;
}

export interface OurLetter extends Letter {
    _template?: DocumentTemplate;
    isOur: true;
}

export interface IncomingLetter extends Letter {
    isOur: false;
}

export interface IncomingLetterNumberConflict {
    id: number;
    number: string;
    isOur: boolean;
    description: string;
    creationDate: string;
    registrationDate: string;
    senderNames: string;
    contractNumber: string;
    documentUrl?: string;
}

export interface IncomingLetterNumberCheck {
    hasConflicts: boolean;
    suggestedNumber: string;
    conflicts: IncomingLetterNumberConflict[];
}

export interface OurLetterContract extends OurLetter {
    _project: ProjectData;
    projectId?: number;
}

export interface IncomingLetterContract extends IncomingLetter {
    _project: ProjectData;
    projectId?: number;
}

export interface OurLetterOffer extends OurLetter {
    _offer: OurOffer;
}

export interface IncomingLetterOffer extends IncomingLetter {
    _offer: ExternalOffer;
}

export interface LetterEvent extends RepositoryDataItem {
    letterId?: number;
    editorId?: number;
    _editor: PersonData;
    eventType: string;
    _lastUpdated?: string;
    comment?: string | null;
    additionalMessage?: string | null;
    versionNumber?: number | null;
    _recipients?: PersonData[] | null;
    recipientsJSON?: string | null;
    _gdFilesBasicData?: drive_v3.Schema$File[];
    gdFilesJSON?: string | null;
}

export interface EntityData extends RepositoryDataItem {
    name?: string;
    shortName?: string;
    address?: string;
    taxNumber?: string;
    /** GUS-1: REGON z rejestru GUS — 9 znaków (siedziba) albo 14 (jednostka lokalna). */
    regon?: string;
    /** GUS-1: numer KRS, 10 cyfr z wiodącymi zerami, dlatego tekst a nie liczba. */
    krs?: string;
    /**
     * GUS-2/GUS-4a — wynik ostatniego porównania z rejestrem GUS, data sprawdzenia
     * i migawka odpowiedzi rejestru. Pola TYLKO DO ODCZYTU po stronie frontu: serwer
     * ich z formularza nie przyjmuje (Entity.ts w PS-nodeJS), a jedyną drogą wejścia
     * danych z rejestru do podmiotu jest trasa /entities/:id/gus/accept (D-GUS-1).
     */
    gusStatus?: "NOT_CHECKED" | "OK" | "DIFF" | "DIFF_MINOR" | "NOT_FOUND" | "CLOSED" | "ERROR";
    gusCheckedAt?: string | null;
    gusSnapshot?: {
        name?: string;
        address?: string;
        regon?: string;
        krs?: string;
        /** Data zakończenia działalności z rejestru; obecna = podmiot już nie działa. */
        closedAt?: string;
    } | null;
    www?: string;
    email?: string;
    phone?: string;
}

export interface PersonData extends RepositoryDataItem {
    systemRoleId?: number;
    name: string;
    surname: string;
    email: string;
    cellphone: string;
    phone: string;
    comment: string;
    _alias: string;
    position: string;
    _entity: EntityData;
    _nameSurnameEmail: string;
    _skillNames?: string;
}

export interface SystemUserData extends RepositoryDataItem {
    name: string;
    surname: string;
    email: string;
    cellphone: string;
    phone: string;
    comment: string;
    _alias: string;
    position: string;
    _entity: EntityData;
    _nameSurnameEmail: string;
    systemRoleId: string;
    systemEmail: string;
    /** GLO-P1: osoba loguje się do FIDmana tym samym kontem Google co do PS. */
    fidmanEnabled?: boolean;
    finEnabled?: boolean;
}

export interface PersonAccountV2Payload {
    personId: number;
    systemRoleId?: number;
    systemEmail?: string;
    googleId?: string;
    googleRefreshToken?: string;
    microsoftId?: string;
    microsoftRefreshToken?: string;
    isActive?: boolean;
    /** GLO-P1: osoba loguje się do FIDmana tym samym kontem Google co do PS. */
    fidmanEnabled?: boolean;
    finEnabled?: boolean;
    /**
     * Tylko w odpowiedzi PUT konta (D-PER-10): zapis dotyczył WŁASNEJ roli wołającego, serwer
     * skasował jego sesję - kolejne żądania dostaną 401, klient ma przejść do logowania.
     */
    _selfSessionRevoked?: boolean;
}

/**
 * ROD-3 (za typami backendu: src/types/types.d.ts): jedno zdarzenie konta osoby = jedna
 * zmieniona wartość (rola, e-mail logowania, aktywność konta, FIDman, zakres projektów,
 * flaga panelu). Tylko odczyt - zapisu przez HTTP nie ma.
 */
export type PersonAccountEventType = "ACCOUNT" | "PROJECT_ASSIGNMENTS" | "STAFF_FLAGS";

export interface PersonAccountEventData {
    id?: number;
    personId: number;
    editorId?: number | null;
    eventType: PersonAccountEventType;
    field: string;
    /** Wartość przed / po zmianie jako JSON (string); null = brak wartości. */
    valueBefore?: string | null;
    valueAfter?: string | null;
    _createdAt?: string;
    _editorName?: string | null;
    _editorSurname?: string | null;
}

export interface PersonProfileV2Payload {
    personId: number;
    headline?: string;
    summary?: string;
    profileIsVisible?: boolean;
}

export interface PersonProfileV2Record extends PersonProfileV2Payload {
    id: number;
}

export interface PersonProfileExperienceV2Payload {
    organizationName?: string;
    positionName?: string;
    description?: string;
    dateFrom?: string;
    dateTo?: string;
    isCurrent?: boolean;
    sortOrder?: number;
}

export interface ExperienceSearchParams {
    searchText?: string;
    organizationName?: string;
    positionName?: string;
    isCurrent?: boolean;
    dateFromAfter?: string;
    dateFromBefore?: string;
    dateToAfter?: string;
    dateToBefore?: string;
}

export interface PersonProfileExperienceV2Record extends PersonProfileExperienceV2Payload {
    id: number;
    personProfileId: number;
}

export interface PersonProfileEducationV2Payload {
    schoolName?: string;
    degreeName?: string;
    fieldOfStudy?: string;
    dateFrom?: string;
    dateTo?: string;
    sortOrder?: number;
}

export interface EducationSearchParams {
    searchText?: string;
    schoolName?: string;
    degreeName?: string;
    fieldOfStudy?: string;
    dateFromAfter?: string;
    dateFromBefore?: string;
    dateToAfter?: string;
    dateToBefore?: string;
}

export interface PersonProfileEducationV2Record extends PersonProfileEducationV2Payload {
    id: number;
    personProfileId: number;
}

export interface SkillDictionaryRecord {
    id: number;
    name: string;
    nameNormalized: string;
    description?: string | null;
}

export interface PersonProfileSkillV2Record {
    id: number;
    personProfileId: number;
    skillId: number;
    levelCode?: string;
    yearsOfExperience?: number;
    sortOrder?: number;
    _skill?: SkillDictionaryRecord;
}

export interface ProfileSkillSearchParams {
    searchText?: string;
    skillId?: number;
    skillIds?: number[];
    levelCode?: string;
    minYearsOfExperience?: number;
}

// --- AI Profile Import types ---

export interface AiProfileExperience {
    _tempId: number;
    organizationName?: string;
    positionName?: string;
    description?: string;
    dateFrom?: string;
    dateTo?: string;
    isCurrent?: boolean;
}

export interface AiProfileEducation {
    _tempId: number;
    schoolName?: string;
    degreeName?: string;
    fieldOfStudy?: string;
    dateFrom?: string;
    dateTo?: string;
}

export interface AiProfileSkill {
    _tempId: number;
    name: string;
    levelCode?: string;
    yearsOfExperience?: number;
}

type AiUsageInfo = { promptTokens: number; completionTokens: number; totalTokens: number };

export interface AiPersonProfileResult {
    experiences: AiProfileExperience[];
    educations: AiProfileEducation[];
    skills: AiProfileSkill[];
    _extractedText?: string;
    _model?: string;
    _usage?: AiUsageInfo;
}

export interface ImportConfirmResponse {
    added: unknown[];
    skipped: unknown[];
    warnings?: string[];
    newDictionaryEntries?: unknown[];
}

// --- End AI Profile Import types ---

export interface DocumentTemplate extends RepositoryDataItem {
    name: string;
    description: string;
    gdId: string;
    _contents: {
        id?: number;
        gdId?: string;
        alias: string;
        caseTypeId: number | null;
    };
    _nameContentsAlias?: string;
}

export interface InvoiceThirdParty {
    entityId?: number | null;
    role?: number | null;
    _entity?: EntityData;
}

export interface Invoice extends RepositoryDataItem {
    number?: string | null;
    description?: string;
    issueDate: string;
    sentDate?: string | null;
    paymentDeadline?: string | null;
    daysToPay: number;
    status: string;
    // Rodzaj dokumentu (np. 'correction')
    invoiceType?: string | null;
    // Flaga pomocnicza dla korekt
    isCorrection?: boolean | null;
    // Numer KSeF faktury źródłowej dla korekty
    originalKsefNumber?: string | null;
    // Nowe pola korekty z backendu
    correctedInvoiceId?: number | null; // ID faktury korygowanej (jeśli ta jest korektą)
    correctionReason?: string | null; // Przyczyna korekty
    _correctedInvoice?: Invoice | null; // Faktura korygowana (join)
    _corrections?: Invoice[]; // Lista korekt tej faktury
    gdId?: string | null;
    _contract: OurContract;
    _editor: PersonData;
    _owner: PersonData;
    _entity: EntityData;
    _lastUpdated?: string;
    _documentOpenUrl?: string;
    _totalGrossValue?: number;
    _totalNetValue?: number;
    paymentStatus?: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'NOT_APPLICABLE';
    paidAmount?: number;
    paymentDate?: string | null;
    // Pola KSeF
    ksefCorrectionType?: 1 | 2 | 3 | null;
    ksefNumber?: string | null;
    ksefStatus?: string | null;
    ksefSessionId?: string | null;
    ksefUpo?: string | null;
    isJstSubordinate?: boolean;
    isGvMember?: boolean;
    includeThirdParty?: boolean;
    thirdPartyEntityId?: number | null;
    _thirdParty?: EntityData;
    _thirdParties?: InvoiceThirdParty[];
}

export interface InvoiceItem extends RepositoryDataItem {
    description: string;
    quantity: number;
    unitPrice: number;
    vatTax: number;
    _parent: Invoice;
    _editor: PersonData;
    _lastUpdated: string;
    _grossValue: number;
    _netValue: number;
    _vatValue: number;
}

export interface Security extends RepositoryDataItem {
    description: string;
    value: number;
    returnedValue: number;
    _remainingValue: number;
    deductionValue: number;
    firstPartRate: number;
    secondPartRate: number;
    firstPartExpiryDate: string;
    secondPartExpiryDate: string;
    isCash: boolean;
    status: string;
    gdFolderId: string;
    gdFolderUrl?: string;
    _contract: OurContract;
    _lastUpdated: string;
    _editor: PersonData;
}

export interface CityData extends RepositoryDataItem {
    name: string;
    code: string;
}

/* ---------- Panel administracyjny ---------- */

/** Samochód służbowy (kilometrówka). Lustro CarData z backendu. */
export interface CarData extends RepositoryDataItem {
    brand: string;
    model?: string | null;
    licensePlateNumber: string;
    mileageSpreadsheetId?: string | null;
    mileageSheetGid?: number | null;
    isActive: boolean;
    comment?: string | null;
}

/** Typ nieobecności. Flagi decydują, z której puli schodzi nieobecność. */
export interface AbsenceTypeData extends RepositoryDataItem {
    name: string;
    color: string;
    countsAgainstLimit: boolean;
    countsAsCare: boolean;
    countsAsHoliday: boolean;
    /** Czy ten typ wolno wpisać na część dnia (godziny od-do), a nie tylko na całe dni. */
    allowsPartialDay: boolean;
    /** Liczba nieobecności używających tego typu - tylko do odczytu. */
    _usageCount?: number;
    /** Ile z nich jest wpisanych na godziny - tylko do odczytu. */
    _partialUsageCount?: number;
}

/**
 * Uprawnienia funkcyjne osoby.
 *
 * UWAGA: `id` to PersonId, a NIE numer wiersza w StaffMembers. Tożsamością rekordu
 * jest osoba - wiersz uprawnień może jeszcze nie istnieć. Klient składa adres zapisu
 * jako `${trasa}/${id}`, więc backend celowo zwraca tu PersonId.
 */
/**
 * Stan ostatniej wysyłki konta osoby do FIDmana - ostatni wiersz `user.upsert` tej osoby
 * w kolejce po stronie serwera (D-PER-8). Typ za backendem (`src/types/types.d.ts`).
 * `requestedEnabled`: czy ta wysyłka włączała (true), czy wyłączała (false) konto.
 */
export interface FidmanUserSyncStatus {
    status: "PENDING" | "SENT" | "FAILED" | "SKIPPED";
    requestedEnabled: boolean | null;
    skipReason: string | null;
    skipReasonLabel: string | null;
    lastError: string | null;
    attempts: number;
    updatedAt: string | null;
}

export interface StaffMemberData extends RepositoryDataItem {
    personId: number;
    isDriver: boolean;
    isInScrum: boolean;
    hasCostInvoiceAccess: boolean;
    hasBankAccess: boolean;
    canLogSiteVisits: boolean;
    canManageSbAccess: boolean;
    /** Aktywność KONTA logowania (U2): odczyt z wiersza, zapis trasą konta v2, nie flagami panelu. */
    isActive: boolean;
    _personName?: string;
    _personSurname?: string;
    _personEmail?: string;
    /** Nazwa podmiotu osoby (JOIN Entities po stronie serwera) - tylko do odczytu. */
    _entityName?: string | null;
    _systemRoleId?: number | null;
    /**
     * Konto osoby - tylko do odczytu w tym oknie. Rolę, e-mail systemowy i flagę FIDmana
     * zapisuje wyłącznie PUT /v2/persons/:id/account (patrz `buildAccountPayload`).
     */
    _systemEmail?: string | null;
    _fidmanEnabled?: boolean;
    _finEnabled?: boolean;
    _hasStaffRow?: boolean;
    /** Ostatnia wysyłka konta do FIDmana; null = nigdy nie wysyłano. Tylko do odczytu. */
    _fidmanSync?: FidmanUserSyncStatus | null;
}

interface Offer extends RepositoryDataItem {
    creationDate?: string;
    alias: string;
    description?: string;
    comment?: string;
    emailAdditionalContent?: string;
    submissionDeadline?: string;
    _type: ContractType;
    _city: CityData;
    typeId?: number;
    cityId?: number;
    form: string;
    isOur: boolean;
    bidProcedure: string;
    employerName?: string;
    _employer?: EntityData;
    status?: string;
    gdFolderId?: string;
    _gdFolderUrl?: string;
    _lastEvent?: OfferEventData | null;
}

export interface OurOffer extends Offer {
    gdDocumentId?: string;
    resourcesGdFolderId?: string;
    _invitationMail?: OfferInvitationMailToProcessData;
    invitationMailId?: number | null;
}

export interface ExternalOffer extends Offer {
    tenderUrl?: string;
    _offerBond?: OfferBondData | null;
}

export interface OfferBondData extends RepositoryDataItem {
    _offer?: OfferData;
    value: number;
    form: string;
    paymentData: string;
    comment?: string | null;
    status: string;
    expiryDate?: string | null;
}

export interface MailData extends RepositoryDataItem {
    uid: number;
    subject: string;
    body?: string;
    from: string;
    to: string;
    date: string;
    flags?: Set<string>;
    _ourOfferId?: number;
    _lastUpdated?: string;
    editorId?: number | null;
    _editor?: PersonData;
}

export interface OfferInvitationMailToProcessData extends MailData {
    status: string;
    _ourOfferId?: number;
    _ourOffer?: OurOfferData;
}

export interface OfferEventData extends RepositoryDataItem {
    offerId?: number;
    editorId?: number;
    _editor: PersonData;
    eventType: string;
    _lastUpdated?: string;
    comment?: string | null;
    additionalMessage?: string | null;
    versionNumber?: number | null;
    _recipients?: PersonData[];
    _gdFilesBasicData?: drive_v3.Schema$File[];
    gdFilesJSON?: string | null;
}

export interface FinancialAidProgrammeData extends RepositoryDataItem {
    name: string;
    alias: string;
    description: string;
    url: string;
    gdFolderId: string;
    _gdFolderUrl?: string;
}

export interface FocusAreaData extends RepositoryDataItem {
    financialAidProgrammeId?: number;
    _financialAidProgramme: FinancialAidProgrammeData;
    name: string;
    alias: string;
    description: string;
    gdFolderId: string;
    _gdFolderUrl?: string;
}

export interface ApplicationCallData extends RepositoryDataItem {
    focusAreaId?: number;
    _focusArea: FocusAreaData;
    description: string;
    url: string;
    startDate: string | null;
    endDate: string | null;
    status: string;
    gdFolderId: string;
    _gdFolderUrl?: string;
}
export interface NeedData extends RepositoryDataItem {
    clientId?: number;
    _client: EntityData;
    name: string;
    description: string;
    status: string;
    applicationCallId?: number | null;
    _applicationCall?: ApplicationCallData | null;
    _focusAreas?: FocusAreaData[];
    _focusAreasNames?: string[] | undefined;
}

export interface NeedsFocusAreasData {
    needId?: number;
    focusAreaId?: number;
    _need: NeedData;
    _focusArea: FocusAreaData;
    comment: string;
}

export interface ContractRoleData extends RepositoryDataItem {
    id: number;
    personId: number | null;
    _person?: PersonData;
    name: string;
    description: string;
    groupName: string;
    /** Zgoda na pokazanie telefonu osoby stronom kontraktu w FIDmanie (zakładka „Zespół”). */
    fidmanPhoneConsent?: boolean;
    contractId?: number | null;
    _contract?: OurContract | OtherContract;
}

export interface ProjectRoleData extends ContractRoleData {
    projectOurId?: string | null;
    _project?: ProjectData;
}

export interface ContractMeetingNoteData extends RepositoryDataItem {
    contractId: number;
    sequenceNumber: number;
    title: string;
    gdDocumentId?: string;
    _documentOpenUrl?: string;
    _documentEditUrl?: string;
    meetingDate?: string;
    createdAt?: string;
    createdByPersonId?: number;
    meetingId?: number | null;
}

export interface MeetingData extends RepositoryDataItem {
    name: string;
    description?: string;
    date?: string;
    location?: string;
    contractId?: number;
    protocolGdId?: string;
    _documentEditUrl?: string;
    _contract?: {
        id?: number;
        number?: string;
        name?: string;
    };
}

export type MeetingArrangementStatus = 'PLANNED' | 'DISCUSSED' | 'CLOSED';

export interface MeetingArrangementData extends RepositoryDataItem {
    name?: string;
    description?: string;
    deadline?: string | null;
    status: MeetingArrangementStatus;
    meetingId?: number;
    caseId?: number;
    _owner?: {
        id?: number;
        name?: string;
        surname?: string;
        email?: string;
    };
    _case?: {
        id?: number;
        name?: string;
        _type?: {
            id?: number;
            name?: string;
            folderNumber?: string;
        };
        _parent?: {
            id?: number;
            name?: string;
        };
    };
}

/**
 * Faktura kosztowa (zakupowa) - pobierana z KSeF
 * Faktury VAT przychodzące od kontrahentów
 */
export interface CostInvoice extends RepositoryDataItem {
    // Podstawowe dane faktury
    ksefNumber: string;
    invoiceNumber: string;
    invoiceType?: string | null;
    issueDate: string;
    saleDate?: string | null;
    dueDate?: string | null;

    // Dane kontrahenta (dostawcy)
    supplierNip: string;
    supplierName: string;
    supplierAddress?: string | null;
    supplierBankAccount?: string | null;
    paymentMethod?: string | null;
    paymentDate?: string | null;

    // Weryfikacja Białej Listy VAT (KAS wl-api) — tylko ostatni wynik
    whiteListStatus?: "NOT_CHECKED" | "VERIFIED_OK" | "VERIFIED_MISMATCH" | "ERROR" | "NOT_APPLICABLE";
    whiteListRequestId?: string | null;
    whiteListCheckedAt?: string | null;

    // Dane finansowe
    netAmount: number;
    vatAmount: number;
    grossAmount: number;
    currency: string;

    // Status płatności
    paymentStatus?: "UNPAID" | "PARTIALLY_PAID" | "PAID" | "NOT_APPLICABLE";
    paidAmount?: number;

    // Pozycje faktury
    _items?: CostInvoiceItem[];

    // Notatki
    notes?: string | null;

    // Metadane
    createdAt?: string;
    _lastUpdated?: string;
    _editor?: PersonData;
}

/**
 * Pozycja faktury kosztowej
 */
export interface CostInvoiceItem {
    id: number;
    lineNumber: number;
    description: string;
    quantity: number;
    unit?: string | null;
    unitPrice: number;
    netValue: number;
    vatRate: number;
    vatValue: number;
    grossValue: number;
}

/**
 * Odpowiedź synchronizacji z KSeF
 */
export interface CostInvoiceSyncResponse {
    success: boolean;
    message: string;
    data: {
        imported: number;
        alreadyAdded: number;
        failedCount: number;
        errorDetails: string[];
    };
}

export type MatchingStatus = 'UNMATCHED' | 'PROPOSED' | 'CONFIRMED' | 'MANUAL';
export type TransferDirection = 'IN' | 'OUT';

export interface BankTransfer extends RepositoryDataItem {
    id: number;
    bankStatementId: number;
    execDate: string;
    amount: number;
    currency: string;
    direction: TransferDirection;
    counterpartyName: string | null;
    counterpartyAccount: string | null;
    description: string | null;
    title: string | null;
    matchingStatus: MatchingStatus;
    operationHash: string;
    canRestoreToQueue?: boolean;
}

export interface BankMatchingCandidate {
    invoiceId: number;
    invoiceNumber?: string;
    grossAmount?: number;
    originalAmount?: number;
    remainingAmount?: number;
    entityName?: string | null;
    paymentDeadline?: string | null;
    contractNumber?: string | null;
    flags?: string[];
}

export interface PendingBankTransfer extends BankTransfer {
    remainingAmount: number;
    matchingCandidates: BankMatchingCandidate[];
    importNeedsReview?: boolean;
}

export interface BankStatement {
    id: number;
    fileName: string;
    accountNumber: string;
    importedAt: string;
    periodFrom: string;
    periodTo: string;
    importedByName: string | null;
    newOperations: number;
    pendingTransfers: number;
}

export interface PaymentAllocation extends RepositoryDataItem {
    id: number;
    bankTransferId: number;
    invoiceId: number | null;
    costInvoiceId: number | null;
    allocatedAmount: number;
    allocatedPercentage: number;
    source: 'AUTO' | 'MANUAL';
    confidence: number | null;
    createdAt: string;
    createdBy: number | null;
    invoiceNumber?: string | null;
}

export interface DuplicateGroup {
    type: 'COUNTERPARTY' | 'INVOICE_NUMBER';
    signal: string;
    transfers: BankTransfer[];
}

export interface WadiumMatchResult {
    bond: {
        id: number;
        offerId: number;
        offerAlias: string | null;
        value: number;
        status: string;
        expiryDate: string | null;
    };
    matchingTransfers: BankTransfer[];
    isReturned: boolean;
}

/** Skrzynka wiadomości na liście Korespondencja (kontrakt API etapu 2, sekcja 3). */
export interface MailMessageMailbox {
    id: number;
    address: string;
    projectId?: number | null;
    projectOurId?: string | null;
    contractId?: number | null;
    /** Ostatnia próba synchronizacji (także przerwana albo nieudana, ISO). */
    lastAttemptAt?: string | null;
    /** Ostatnia synchronizacja doczytana do końca bez błędu (ISO): tylko z niej ekran pisze "Zsynchronizowano". */
    lastSuccessAt?: string | null;
    lastError?: string | null;
}

export interface MailSentMatch {
    mailboxId: number;
    level: "HIGH" | "LOW" | "CONFLICT" | "NONE";
    letterId?: number;
    letterNumber?: string | number;
    reasons?: string[];
    /** Kopia w Wysłanych, na której stoi propozycja: jej numer (odsyłany przy potwierdzeniu) i jej adresaci. */
    locationId?: number;
    to?: string;
    cc?: string | null;
}

export interface MailAttachmentInfo {
    part: string;
    filename: string;
    contentType: string;
    size: number;
    inline?: boolean;
}

/** Wiersz listy wątków (`POST /correspondenceMessages`) - najnowsza widoczna wiadomość wątku. */
export interface MailMessageData extends RepositoryDataItem {
    subject: string;
    from: string;
    to: string;
    cc?: string | null;
    date: string;
    messagesInThread?: number;
    hasAttachments?: boolean;
    _mailbox?: MailMessageMailbox;
    _regardingLetter?: { id: number; number?: string | number | null };
    _letters?: { id: number; number: string | number; envelopeLocked?: boolean }[];
    /** `fromLetter`: sprawa wynika z powiązanego pisma - odpina się ją w piśmie, nie w mailu. */
    _case?: { id: number; name?: string; _typeFolderNumber_TypeName_Number_Name?: string; fromLetter?: boolean } | null;
    _sentMatch?: MailSentMatch;
}

/** Wiadomość w wątku (`GET /correspondenceMessages/:id`). */
export interface MailThreadMessage extends MailMessageData {
    replyFrom?: { mailboxId: number; address: string } | null;
    hidden?: boolean;
    canHide?: boolean;
    body?: string | null;
    html?: string | null;
    attachments?: MailAttachmentInfo[];
    /** Polożenia wiadomości na serwerze; `deletedAt` = usunięta z serwera. */
    locations?: { mailboxId: number; folder: string; direction: "IN" | "OUT"; deletedAt?: string | null }[];
}
