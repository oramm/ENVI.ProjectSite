import { ErrorServerResponse } from "../../../Typings/bussinesTypes";
import MainSetup from "../MainSetupReact";

/** Błąd HTTP z zachowanym kodem i treścią odpowiedzi serwera (np. aktualny rekord przy 409). */
type HttpError = Error & { status?: number; details?: unknown };

export default class ToolsFetch {
    static contractSharingErrorMessage(code: string): string {
        const messages: Record<string, string> = {
            SHORTCUT_NOT_READY: "Umowa jest zapisana, ale skrót do wspólnych dokumentów nie został potwierdzony. Ponów zapis bez zmiany danych, aby dokończyć tę samą umowę.",
            STALE_REVISION: "Wspólny kamień zmienił się od wyboru. Odśwież listę i wybierz go ponownie.",
            TYPE_UNAVAILABLE: "Ten kamień nie jest dostępny dla wybranego typu umowy.",
            CROSS_PROJECT: "Wspólny kamień musi należeć do tego samego projektu.",
            ROLE_DENIED: "Nie masz uprawnienia do przypięcia wspólnego kamienia.",
            SCOPE_DENIED: "Nie masz dostępu do całej wspólnej pracy.",
            OPERATION_IN_PROGRESS: "Trwa zmiana przypięć tego kamienia. Spróbuj później.",
            TYPE_MISMATCH: "Wybrany kamień nie kwalifikuje się do przypięcia.",
            IDEMPOTENCY_CONFLICT: "Dane różnią się od poprzedniej próby zapisu. Przywróć poprzednie dane i ponów; jeśli to niemożliwe, skontaktuj się z administratorem.",
            DEPENDENCY_CONFLICT: "Nie można teraz utworzyć tej umowy. Sprawdź jej dane i stan projektu.",
            OBJECT_NOT_FOUND: "Wybrany kamień lub projekt nie jest już dostępny.",
            INVALID_REQUEST: "Wybór wspólnego kamienia jest niekompletny. Wybierz go ponownie.",
        };
        return messages[code] ?? code;
    }

    private static getClientErrorSecret(): string | null {
        const runtimeSecret = (window as any).__BUG_CLIENT_ERROR_SECRET__;
        if (typeof runtimeSecret === "string" && runtimeSecret.trim().length > 0) {
            return runtimeSecret.trim();
        }

        const storageSecret = window.localStorage.getItem("BUG_CLIENT_ERROR_SECRET");
        if (typeof storageSecret === "string" && storageSecret.trim().length > 0) {
            return storageSecret.trim();
        }

        return null;
    }

    /**
     * Sesja padła po stronie serwera, mimo że klient uważał się za zalogowanego.
     * Dzieje się tak, gdy komuś zmieniono rolę systemową (backend kasuje wtedy jego sesje,
     * żeby nowe uprawnienia obowiązywały od razu) albo gdy sesja wygasła.
     *
     * Bez tego użytkownik dostawałby serię komunikatów o błędach i dopiero po ręcznym
     * odświeżeniu strony zobaczyłby ekran logowania.
     *
     * Czyścimy CAŁY sessionStorage, nie tylko dane użytkownika: leżą tam też podręczne kopie
     * repozytoriów i wyników tabel, a po zmianie roli są to dane, których zalogowany
     * ponownie może już nie mieć prawa oglądać.
     */
    private static sessionExpiredHandled = false;

    /** Dla ścieżek omijających fetchJsonWithSafeError (własna obsługa błędów). */
    static notifySessionExpired() {
        this.handleSessionExpired();
    }

    private static handleSessionExpired() {
        // Ekran logowania sam odpytuje /session i dostaje 401 - to normalny stan startowy,
        // nie wygaśnięcie. Reagujemy tylko, gdy klient miał zapamiętanego użytkownika.
        if (!MainSetup.currentUserOrNull) return;
        // Jedno przeładowanie na sesję - równoległe żądania nie mogą zapętlić strony.
        if (this.sessionExpiredHandled) return;
        this.sessionExpiredHandled = true;

        console.warn("Sesja wygasła lub została unieważniona - przechodzę do ekranu logowania.");
        window.sessionStorage.clear();
        window.location.reload();
    }

    static async fetchJsonWithSafeError(url: string, options: RequestInit = {}, customErrorMsg?: string) {
        let httpStatus: number | undefined;
        let details: unknown;
        try {
            const response = await fetch(url, options);

            if (!response.ok) {
                httpStatus = response.status;
                if (httpStatus === 401) this.handleSessionExpired();
                const errorDetails: ErrorServerResponse & { error?: string | { code?: string; message?: string } } =
                    await response.json().catch(() => ({}));
                details = errorDetails;
                const apiError = errorDetails.error;
                const code = typeof apiError === "object" ? apiError?.code : undefined;
                const isContractSharing = url.includes('/contractReact') || url.includes('/milestones/sharing/');
                throw new Error(code && isContractSharing ? this.contractSharingErrorMessage(code) :
                    errorDetails.errorMessage || (typeof apiError === "string" ? apiError : apiError?.message) ||
                    `Błąd serwera (${httpStatus})`);
            }

            return await response.json();
        } catch (error) {
            let wrapped: Error;
            if (error instanceof TypeError && httpStatus === undefined) {
                wrapped = new Error(customErrorMsg || `Brak połączenia z serwerem, sprawdź połączenie internetowe`);
            } else if (error instanceof Error) {
                wrapped = new Error(customErrorMsg || error.message);
            } else {
                wrapped = new Error(customErrorMsg || `Nieznany błąd klienta`);
            }
            // Status HTTP jest potrzebny wywołującemu, by odróżnić błąd deterministyczny
            // (4xx — powtórka nic nie da) od chwilowego (5xx / brak sieci).
            if (httpStatus !== undefined) Object.assign(wrapped, { status: httpStatus, details });
            throw wrapped;
        }
    }

    /** Funkcja pomocnicza do ponawiania żądań */
    static async fetchWithRetry(url: string, options: RequestInit, retries = 3, delay = 1000, customErrorMsg?: string) {
        const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

        for (let i = 0; i < retries; i++) {
            try {
                return await this.fetchJsonWithSafeError(url, options, customErrorMsg);
            } catch (error) {
                if (this.isNonRetryable(error) || i === retries - 1) throw error;
                await sleep(delay);
            }
        }
    }

    /**
     * Statusy deterministyczne: powtórka da dokładnie ten sam błąd, a niepotrzebnie
     * powtórzy ciężkie operacje serwera (transakcja + Google Drive) — tak powstawały
     * trzy identyczne 409 z jednego kliknięcia "Zatwierdź".
     * Celowo BEZ 404 (wyścig przy odpytywaniu /sessionTaskStatus) i BEZ 429 (rate limiter
     * jest oknem czasowym) — tam ponowienie ma sens.
     */
    private static readonly NON_RETRYABLE_STATUSES = [400, 401, 403, 409, 422, 428];

    private static isNonRetryable(error: unknown): boolean {
        const status = (error as HttpError)?.status;
        return typeof status === "number" && this.NON_RETRYABLE_STATUSES.includes(status);
    }

    /**
     * Wysyła raport błędu klienta na serwer
     * @param error - błąd do zgłoszenia
     * @param additionalData - dodatkowe dane kontekstowe
     */
    static async sendClientErrorReport(error: unknown, additionalData?: any) {
        try {
            const secret = this.getClientErrorSecret();

            const message = error instanceof Error ? error.message : String(error || "Unknown client error");
            const stack = error instanceof Error ? error.stack : undefined;

            const errorData = {
                message,
                stack,
                path: window.location.pathname,
                route: window.location.hash || window.location.pathname,
                userAgent: navigator.userAgent,
                tags: ["frontend", "repository"],
                statusCode: 500,
                context: {
                    repositoryName: additionalData?.repositoryName,
                    action: additionalData?.action,
                    details: additionalData,
                },
            };

            const headers: Record<string, string> = {
                "Content-Type": "application/json",
            };

            if (secret) {
                headers["x-client-error-secret"] = secret;
            }

            await fetch(MainSetup.serverUrl + "client-error", {
                method: "POST",
                headers,
                credentials: "include",
                body: JSON.stringify(errorData),
            });

            console.log("Raport błędu klienta został wysłany na serwer");
        } catch (reportError) {
            console.error("Nie udało się wysłać raportu błędu klienta:", reportError);
        }
    }
}
