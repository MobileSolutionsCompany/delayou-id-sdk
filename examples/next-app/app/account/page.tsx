import {headers} from "next/headers";
import {redirect} from "next/navigation";
import {handle} from "../../lib/auth";

export const dynamic = "force-dynamic";

export default async function Account() {
    const origin = process.env.DELAYOU_ORIGIN;
    if (!origin) throw new Error("Configure DELAYOU_ORIGIN on the server");
    const result = await handle(new Request(new URL("/api/profile", origin), {headers: await headers()}));
    if (result.status === 401) redirect("/");
    if (!result.ok) return <p role="alert">Сейчас не удалось открыть профиль.</p>;
    const profile = await result.json();
    return (
        <main>
            <h1>Личный кабинет</h1>
            <p>Ваш идентификатор в приложении</p>
            <code>{profile.subject}</code>
            <a href="/">Вернуться в профиль</a>
        </main>
    );
}
