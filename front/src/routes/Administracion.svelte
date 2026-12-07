<script>
    import { onMount } from 'svelte';
    import { get } from 'svelte/store';
    import { BACK_PATH, APP_NAME } from '../lib/stores/stores.js';

    import { requirePermission, withMinDelay } from '../lib/auth.js';
    import { PERMISSIONS } from '../lib/constants/Permissions.js';
    import { DataAccessFetch } from '../lib/services/DataAccessFetch.js';
    import { successMessage, errorMessage } from '../lib/services/ToastDialoguer.js';
    import folder from '../assets/folder.png';

    import Title from '../components/snippets/Page_Title.svelte';
    import Main from '../components/Main.svelte';
    import Nav from '../components/Nav.svelte';
    import Loading from '../components/snippets/Loading.svelte';

    const dataAccess = new DataAccessFetch();

    $: appName = $APP_NAME;
    let comp = 'Administración';

    let ready = false;

    // --- Control de heartbeats ---
    let listening = false;
    let listeningBusy = false;

    async function fetchListening()
    {
        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.getData(`${BACK_PATH_}/devices/listening`);

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
            return;
        }

        listening = (await serverResponse.response.json())['response'].listening;
    }

    async function setListening(enabled)
    {
        listeningBusy = true;
        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.patchData(`${BACK_PATH_}/devices/listening`, { enabled });
        listeningBusy = false;

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
            return;
        }

        listening = (await serverResponse.response.json())['response'].listening;
        successMessage(listening ? 'Registro de heartbeats reanudado.' : 'Registro de heartbeats pausado.');
    }

    // --- Nombre y favicon de la app ---
    const MAX_FAVICON_BYTES = 350 * 1024;
    const ACCEPTED_FAVICON_TYPES = 'image/png,image/x-icon,image/vnd.microsoft.icon,image/svg+xml,image/jpeg,image/gif,image/webp';

    let appNameDraft = '';
    let faviconDraft = null;
    let settingsBusy = false;

    async function fetchSettings()
    {
        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.getData(`${BACK_PATH_}/settings`);

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
            return;
        }

        let settings = (await serverResponse.response.json())['response'];
        appNameDraft = settings.appName;
        faviconDraft = settings.favicon;
    }

    function onFaviconChange(event)
    {
        let file = event.target.files?.[0];
        event.target.value = '';
        if(!file) return;

        if(file.size > MAX_FAVICON_BYTES)
        {
            errorMessage('La imagen es demasiado pesada (máximo ~350 KB).');
            return;
        }

        let reader = new FileReader();
        reader.onload = () => { faviconDraft = reader.result; };
        reader.readAsDataURL(file);
    }

    async function saveSettings()
    {
        settingsBusy = true;
        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.patchData(`${BACK_PATH_}/settings`, {
            appName: appNameDraft,
            favicon: faviconDraft
        });
        settingsBusy = false;

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
            return;
        }

        let settings = (await serverResponse.response.json())['response'];
        APP_NAME.set(settings.appName);

        let link = document.querySelector('link[rel="icon"]');
        if(link && settings.favicon) link.href = settings.favicon;

        successMessage('Configuración guardada.');
    }

    onMount(async () =>
    {
        await withMinDelay(async () =>
        {
            let user = await requirePermission(PERMISSIONS.ADMIN);
            if(user)
            {
                await fetchListening();
                await fetchSettings();
            }
            return user;
        });

        ready = true;
    });
</script>

<Title {appName} {comp} />

<Main>
    <div class="flex w-screen h-screen p-8 bg-slate-900 items-center justify-center">
        <div class="flex flex-col p-4 w-full h-full bg-slate-200 rounded-lg shadow-md gap-4 {ready ? 'overflow-y-auto' : 'items-center justify-center'}">

            <Nav currentView={'administracion'} />

            {#if !ready}

            <Loading />

            {:else}

            <h1 class="text-2xl font-bold px-2">Administración</h1>

            <!-- Control de heartbeats -->
            <div class="flex flex-col gap-3 mx-2 p-4 bg-slate-100 rounded-lg">
                <h2 class="text-lg font-semibold">Registro de heartbeats</h2>
                <div class="flex items-center gap-4">
                    <span class="px-4 py-1 rounded-full text-sm font-semibold
                        {listening ? 'bg-green-600 text-white' : 'bg-red-500 text-white'}">
                        {listening ? 'Activo' : 'Pausado'}
                    </span>
                    <button on:click={() => setListening(false)} disabled={listeningBusy || !listening}
                        class="px-4 py-2 bg-red-400 text-white rounded-md hover:bg-red-500 disabled:opacity-40 disabled:cursor-not-allowed">
                        Pausar
                    </button>
                    <button on:click={() => setListening(true)} disabled={listeningBusy || listening}
                        class="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed">
                        Reanudar
                    </button>
                </div>
                <p class="text-sm text-gray-600">
                    Pausado, el servidor responde 200 a cada heartbeat pero no actualiza ni registra nada —
                    útil para tocar el ABM de equipos sin ruido de los agentes reales.
                </p>
            </div>

            <!-- Nombre y favicon de la app -->
            <div class="flex flex-col gap-3 mx-2 p-4 bg-slate-100 rounded-lg">
                <h2 class="text-lg font-semibold">Nombre y favicon de la app</h2>

                <label class="flex flex-col gap-1 max-w-sm">
                    <span class="text-sm text-gray-600">Nombre de la app</span>
                    <input type="text" bind:value={appNameDraft} class="px-3 py-2 rounded-md border border-gray-300" />
                </label>

                <div class="flex items-center gap-3">
                    <img src={faviconDraft || '/favicon.svg'} alt="Favicon actual" class="w-10 h-10 rounded border border-gray-300 bg-white object-contain p-1" />

                    <input type="file" id="favicon-input" accept={ACCEPTED_FAVICON_TYPES} on:change={onFaviconChange} class="hidden" />
                    <label for="favicon-input"
                        class="flex items-center gap-2 px-3 py-2 bg-slate-200 rounded-md border border-gray-300 hover:bg-slate-300 cursor-pointer text-sm">
                        <img src={folder} alt="" class="w-4 h-4" />
                        Elegir archivo
                    </label>
                </div>
                <p class="text-xs text-gray-600">PNG, ICO, SVG, JPEG, GIF o WEBP. Máximo ~350 KB.</p>

                <div>
                    <button on:click={saveSettings} disabled={settingsBusy}
                        class="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed">
                        Guardar
                    </button>
                </div>
            </div>

            {/if}

        </div>
    </div>
</Main>
