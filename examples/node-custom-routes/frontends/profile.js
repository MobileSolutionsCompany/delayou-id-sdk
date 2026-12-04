export async function loadSubject() {
    const response = await fetch("/api/profile", {cache: "no-store"});
    if (response.status === 401) return null;
    if (!response.ok) throw new Error("Не удалось загрузить профиль. Обновите страницу.");
    const {subject} = await response.json();
    return subject;
}
