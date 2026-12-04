import type {Metadata} from "next";
import type {ReactNode} from "react";
import "@delayou/id-sdk/react/styles.css";
import "./example.css";

export const metadata: Metadata = {title: "Delayou ID · Next.js"};

export default function Layout({children}: {children: ReactNode}) {
    return (
        <html lang="ru">
            <body>{children}</body>
        </html>
    );
}
