import { type ReactNode } from "react";
export interface Organization {
    id: string;
    name: string;
}
export interface UserMenuProfile {
    subject: string;
    name?: string;
    email?: string;
}
export declare function SignInButton({ href, children, }: {
    href?: string;
    children?: ReactNode;
}): import("react").JSX.Element;
export declare function UserMenu({ profile, action }: {
    profile: UserMenuProfile;
    action?: string;
}): import("react").JSX.Element;
export declare function OrganizationSwitcher({ organizations, current, action, }: {
    organizations: readonly Organization[];
    current: string | null;
    action?: string;
}): import("react").JSX.Element;
