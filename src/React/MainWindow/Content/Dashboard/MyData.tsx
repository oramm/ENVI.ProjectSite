// MyDataCard.tsx
import React from "react";
import { Card } from "../../../../View/ui";
import MainSetup from "../../../MainSetupReact";

interface MyDataProps {
    title?: string;
    className?: string;
    style?: React.CSSProperties;
    renderExtraContent?: () => React.ReactNode;
}

export default function MyData({ title = "Moje Dane", className, style, renderExtraContent }: MyDataProps) {
    const currentUser = MainSetup.currentUserOrNull;

    if (!currentUser) {
        return (
            <Card className={className} style={style}>
                <Card.Body>
                    <Card.Title className="tw-mb-2" style={{ fontWeight: 600, fontSize: 18 }}>
                        {title}
                    </Card.Title>
                    <div className="tw-text-ps-text-secondary tw-text-ps-sm">Trwa synchronizacja danych użytkownika...</div>
                </Card.Body>
            </Card>
        );
    }

    const { userName, systemEmail, systemRoleName } = currentUser;

    return (
        <Card className={className} style={style}>
            <Card.Body>
                <div className="tw-flex tw-justify-between tw-items-center tw-mb-2">
                    <Card.Title className="tw-mb-0" style={{ fontWeight: 600, fontSize: 18 }}>
                        {title}
                    </Card.Title>
                </div>
                <div className="tw-mb-2">
                    <div className="tw-flex tw-items-center tw-mb-1">
                        <span style={{ fontSize: 18, marginRight: 8 }}>👤</span>
                        <span className="tw-font-ps-semibold tw-text-ps-text-secondary tw-text-ps-sm">{userName}</span>
                    </div>
                    <div className="tw-flex tw-items-center tw-mb-1">
                        <span style={{ fontSize: 18, marginRight: 8 }}>✉️</span>
                        <span className="tw-text-ps-text-secondary tw-text-ps-sm">{systemEmail}</span>
                    </div>
                    <div className="tw-flex tw-items-center">
                        <span style={{ fontSize: 18, marginRight: 8 }}>🔑</span>
                        <span className="tw-text-ps-text-secondary tw-text-ps-sm">{systemRoleName}</span>
                    </div>
                </div>
                {renderExtraContent && <div className="tw-mt-2">{renderExtraContent()}</div>}
            </Card.Body>
        </Card>
    );
}
