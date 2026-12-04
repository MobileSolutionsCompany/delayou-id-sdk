<script setup>
import {onMounted, onUnmounted, ref} from "vue";
import {loadSubject} from "../profile.js";

const state = ref("loading");
const subject = ref("");

async function refresh() {
    state.value = "loading";
    try {
        subject.value = await loadSubject();
        state.value = subject.value ? "signed-in" : "guest";
    } catch {
        state.value = "error";
    }
}

function onPageShow(event) {
    if (event.persisted) refresh();
}
onMounted(() => {
    refresh();
    window.addEventListener("pageshow", onPageShow);
});
onUnmounted(() => window.removeEventListener("pageshow", onPageShow));
</script>

<template>
    <main>
        <h1>Вход через Delayou ID · Vue</h1>
        <p v-if="state === 'loading'" role="status">Проверяем сеанс…</p>
        <p v-else-if="state === 'error'" role="alert">Не удалось загрузить профиль. <button @click="refresh">Повторить</button></p>
        <a v-else-if="state === 'guest'" href="/auth/login">Войти через Delayou ID</a>
        <template v-else>
            <p>Ваш ID: <code>{{ subject }}</code></p>
            <a href="/account">Личный кабинет</a>
            <form method="post" action="/auth/logout"><button>Выйти</button></form>
        </template>
    </main>
</template>
