"use client";
import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { useId } from "react";
function localPath(path) {
    if (!/^\/(?!\/)[a-zA-Z0-9/._~\-]*$/.test(path))
        throw Error("Expected a same-origin action path");
    return path;
}
export function SignInButton({ href = "/auth/login", children = "Войти через Delayou ID", }) {
    return (_jsx("a", { className: "dy-button", href: localPath(href), children: children }));
}
export function UserMenu({ profile, action = "/auth/logout" }) {
    return (_jsxs("details", { className: "dy-user-menu", children: [_jsx("summary", { children: profile.name ?? profile.email ?? "Учётная запись" }), _jsxs("dl", { children: [_jsx("dt", { children: "\u0418\u0434\u0435\u043D\u0442\u0438\u0444\u0438\u043A\u0430\u0442\u043E\u0440 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F" }), _jsx("dd", { children: _jsx("code", { children: profile.subject }) }), profile.email && profile.email !== profile.name && (_jsxs(_Fragment, { children: [_jsx("dt", { children: "\u042D\u043B\u0435\u043A\u0442\u0440\u043E\u043D\u043D\u0430\u044F \u043F\u043E\u0447\u0442\u0430" }), _jsx("dd", { children: profile.email })] }))] }), _jsx("form", { action: localPath(action), method: "post", children: _jsx("button", { className: "dy-button", type: "submit", children: "\u0412\u044B\u0439\u0442\u0438" }) })] }));
}
export function OrganizationSwitcher({ organizations, current, action = "/auth/organization", }) {
    const id = useId();
    return (_jsxs("form", { className: "dy-switcher", action: localPath(action), method: "post", children: [_jsx("label", { htmlFor: id, children: "\u041F\u0440\u043E\u0444\u0438\u043B\u044C" }), _jsxs("select", { id: id, name: "organization", defaultValue: current ?? "personal", children: [_jsx("option", { value: "personal", children: "\u041B\u0438\u0447\u043D\u044B\u0439 \u043F\u0440\u043E\u0444\u0438\u043B\u044C" }), organizations.map(organization => (_jsx("option", { value: organization.id, children: organization.name }, organization.id)))] }), _jsx("button", { className: "dy-button", type: "submit", children: "\u041F\u0435\u0440\u0435\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u043F\u0440\u043E\u0444\u0438\u043B\u044C" })] }));
}
