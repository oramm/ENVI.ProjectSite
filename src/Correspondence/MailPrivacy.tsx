import React from "react";
import MainSetup from "../React/MainSetupReact";
import { psStatusBase, psTone } from "../View/psAppearance";

export const canManagePrivacy = () => MainSetup.isRoleAllowed(MainSetup.STAFF_ROLES);

export function ConfidentialBadge({ confidential }: { confidential?: boolean }) {
    return confidential && canManagePrivacy() ? <span className={`${psStatusBase} ${psTone.warning}`}>Poufne</span> : null;
}
