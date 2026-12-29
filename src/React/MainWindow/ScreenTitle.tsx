import React from "react";
import { Link, useLocation } from "react-router-dom";

/** Działy menu głównego i adresy ich ekranów: z tego podświetla się menu i powstaje ścieżka nad ekranem. */
const SECTIONS = {
    Kontrakty: ["/contracts", "/contract", "/projectTopics", "/tasksGlobal", "/visits"],
    Pisma: ["/letters", "/correspondence"],
    Oferty: ["/offers"],
    Faktury: ["/invoices", "/invoice", "/costInvoices", "/cost-invoice", "/bankSync"],
    Kontakty: ["/entities", "/persons", "/person", "/admin/gusEntities"],
    Biuro: ["/scrumboard", "/vacations", "/mileage", "/pettyCash", "/admin"],
    Narzędzia: ["/enviPodpis", "/sbInstaller"],
};
export type MenuSection = keyof typeof SECTIONS;

/** Pierwszy pasujący dział, więc „Kontakty” z adresem GUS wygrywają z całym „/admin” w „Biurze”. */
export function menuSection(pathname: string): MenuSection | undefined {
    return (Object.keys(SECTIONS) as MenuSection[])
        .find(name => SECTIONS[name].some(path => pathname === path || pathname.startsWith(path + "/")));
}

/** Nagłówek ekranu jako ostatni człon ścieżki: Start / dział menu / (ekran nadrzędny) / tytuł. */
export function ScreenTitle({ title, parent, className }: { title: React.ReactNode; parent?: React.ReactNode; className?: string }) {
    const section = menuSection(useLocation().pathname);
    return <nav aria-label="Ścieżka" className={className}>
        <ol className="ui-breadcrumb screen-title tw-items-baseline tw-mb-0">
            <li className="ui-breadcrumb-item"><Link to="/" className="tw-no-underline">Start</Link></li>
            {section && section !== title && <li className="ui-breadcrumb-item tw-text-ps-text-secondary">{section}</li>}
            {parent && <li className="ui-breadcrumb-item tw-flex tw-items-baseline">{parent}</li>}
            <li className="ui-breadcrumb-item tw-flex tw-items-baseline" aria-current="page"><h1 className="tw-text-ps-xl tw-font-ps-semibold tw-mb-0">{title}</h1></li>
        </ol>
    </nav>;
}
