"use client";

import {useId, type ReactNode} from "react";

export interface Organization {
    id: string;
    name: string;
}

export interface UserMenuProfile {
    subject: string;
    name?: string;
    email?: string;
}

function localPath(path: string) {
    if (!/^\/(?!\/)[a-zA-Z0-9/._~\-]*$/.test(path)) throw Error("Expected a same-origin action path");
    return path;
}

export function SignInButton({
    href = "/auth/login",
    children = "Войти через Delayou ID",
}: {
    href?: string;
    children?: ReactNode;
}) {
    return (
        <a
            className="dy-button"
            href={localPath(href)}>
            {children}
        </a>
    );
}

export function UserMenu({profile, action = "/auth/logout"}: {profile: UserMenuProfile; action?: string}) {
    return (
        <details className="dy-user-menu">
            <summary>{profile.name ?? profile.email ?? "Учётная запись"}</summary>
            <dl>
                <dt>Идентификатор пользователя</dt>
                <dd>
                    <code>{profile.subject}</code>
                </dd>
                {profile.email && profile.email !== profile.name && (
                    <>
                        <dt>Электронная почта</dt>
                        <dd>{profile.email}</dd>
                    </>
                )}
            </dl>
            <form
                action={localPath(action)}
                method="post">
                <button
                    className="dy-button"
                    type="submit">
                    Выйти
                </button>
            </form>
        </details>
    );
}

export function OrganizationSwitcher({
    organizations,
    current,
    action = "/auth/organization",
}: {
    organizations: readonly Organization[];
    current: string | null;
    action?: string;
}) {
    const id = useId();
    return (
        <form
            className="dy-switcher"
            action={localPath(action)}
            method="post">
            <label htmlFor={id}>Профиль</label>
            <select
                id={id}
                name="organization"
                defaultValue={current ?? "personal"}>
                <option value="personal">Личный профиль</option>
                {organizations.map(organization => (
                    <option
                        key={organization.id}
                        value={organization.id}>
                        {organization.name}
                    </option>
                ))}
            </select>
            <button
                className="dy-button"
                type="submit">
                Переключить профиль
            </button>
        </form>
    );
}
