import { useEffect, useState } from "react";
import MainSetup from "../React/MainSetupReact";

export interface SbOwnAccessView {
    status: "INVITED" | "ACTIVE";
    githubState: "PENDING" | "LINKED" | "UNLINKED";
    githubLogin: string | null;
    driveState: "READY" | "MISSING";
    isGrantedManually: boolean;
}

export interface SbOwnAccess {
    canManage: boolean;
    canSeeSb: boolean;
    sb: SbOwnAccessView | null;
}

export async function fetchSbAccess(): Promise<SbOwnAccess | "error"> {
    try {
        const response = await fetch(`${MainSetup.serverUrl}sbAccess/access`, { credentials: "include" });
        if (response.status === 401 || response.status === 403)
            return { canManage: false, canSeeSb: false, sb: null };
        if (!response.ok) return "error";
        return await response.json();
    } catch {
        return "error";
    }
}

export async function linkOwnGithubAccount(login: string): Promise<
    { ok: true; result: string; note: string } | { ok: false; status: number; message: string }
> {
    try {
        const response = await fetch(`${MainSetup.serverUrl}sbAccess/me/githubAccount`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ githubLogin: login }),
        });
        if (!response.ok) {
            let message = "";
            try {
                const body = await response.json();
                if (typeof body?.errorMessage === "string") message = body.errorMessage;
            } catch { /* Odpowiedź bez JSON zachowuje kod błędu. */ }
            return { ok: false, status: response.status, message };
        }
        const body = await response.json();
        return { ok: true, result: body.result, note: body.note };
    } catch {
        return { ok: false, status: 0, message: "" };
    }
}

/** Ostatnia odpowiedź serwera dla tej osoby: następny ekran otwiera się z nią od razu i sprawdza dostęp w tle. */
let known: { user: string; access: SbOwnAccess } | null = null;

const toView = (access: SbOwnAccess) => ({
    state: access.canSeeSb && access.sb ? ("granted" as const) : ("denied" as const),
    access,
});

export function useSbAccess(enabled = true) {
    const user = MainSetup.currentUserOrNull?.systemEmail;
    const remembered = known && known.user === user ? toView(known.access) : { state: "loading" as const, access: null };
    const [view, setView] = useState<{
        state: "loading" | "error" | "denied" | "granted";
        access: SbOwnAccess | null;
    }>(enabled ? remembered : { state: "denied", access: null });
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        if (!enabled) {
            setView({ state: "denied", access: null });
            return;
        }
        let active = true;
        setView(remembered);
        fetchSbAccess().then(access => {
            if (!active) return;
            if (access === "error") return setView({ state: "error", access: null });
            if (user) known = { user, access };
            setView(toView(access));
        });
        return () => { active = false; };
    }, [enabled, revision]);

    return {
        ...(enabled ? view : { state: "denied" as const, access: null }),
        reload: () => setRevision(value => value + 1),
    };
}
