import {headers} from "next/headers";
import {
    OrganizationSwitcher,
    SignInButton,
    UserMenu,
    type Organization,
    type UserMenuProfile,
} from "@delayou/id-sdk/react";
import {handle} from "../lib/auth";

export const dynamic = "force-dynamic";
type Profile = UserMenuProfile & {organizations: Organization[]; organizationId: string | null};

export default async function Home() {
    const origin = process.env.DELAYOU_ORIGIN;
    const result = origin
        ? await handle(new Request(new URL("/api/profile", origin), {headers: new Headers(await headers())}))
        : new Response(null, {status: 503});
    const profile: Profile | null = result.ok ? await result.json() : null;
    return (
        <main>
            <p>Delayou ID · Next.js</p>
            <h1>{profile ? "Ваш профиль" : "Вход в приложение"}</h1>
            {profile ? (
                <>
                    <a href="/account">Открыть личный кабинет</a>
                    <UserMenu profile={profile} />
                    <OrganizationSwitcher
                        organizations={profile.organizations}
                        current={profile.organizationId}
                    />
                </>
            ) : result.status === 401 ? (
                <SignInButton />
            ) : result.status === 403 ? (
                <form
                    action="/auth/organization"
                    method="post">
                    <p role="alert">Выбранный профиль организации недоступен.</p>
                    <button
                        className="dy-button"
                        name="organization"
                        value="personal">
                        В личный профиль
                    </button>
                </form>
            ) : (
                <p role="alert">Сервис входа временно недоступен.</p>
            )}
        </main>
    );
}
