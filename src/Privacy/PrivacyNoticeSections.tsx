import React from "react";
import type { PrivacyNotice } from "./privacyApi";

export default function PrivacyNoticeSections({ sections }: { sections: PrivacyNotice["sections"] }) {
    return <>{sections.map(section => <section className="tw-mb-6" key={section.heading}>
        <h2 className="tw-text-ps-md tw-font-ps-semibold">{section.heading}</h2>
        <p className="tw-whitespace-pre-line">{section.text}</p>
    </section>)}</>;
}
