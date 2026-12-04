<script>
    import {onMount} from "svelte";
    import {loadSubject} from "../profile.js";

    let profile = $state();
    function refresh() {
        profile = loadSubject();
    }
    onMount(refresh);
</script>

<svelte:window onpageshow={(event) => { if (event.persisted) refresh(); }} />

<main>
    <h1>Вход через Delayou ID · Svelte</h1>
    {#if profile}
        {#await profile}
            <p role="status">Проверяем сеанс…</p>
        {:then subject}
            {#if subject}
                <p>Ваш ID: <code>{subject}</code></p>
                <a href="/account">Личный кабинет</a>
                <form method="post" action="/auth/logout"><button>Выйти</button></form>
            {:else}
                <a href="/auth/login">Войти через Delayou ID</a>
            {/if}
        {:catch}
            <p role="alert">Не удалось загрузить профиль. <button onclick={refresh}>Повторить</button></p>
        {/await}
    {/if}
</main>
