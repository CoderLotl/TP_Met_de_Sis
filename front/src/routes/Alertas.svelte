<script>
    import { onMount } from 'svelte';
    import { get } from 'svelte/store';
    import { BACK_PATH, APP_NAME } from '../lib/stores/stores.js';

    import { requirePermission, withMinDelay } from '../lib/auth.js';
    import { PERMISSIONS } from '../lib/constants/Permissions.js';
    import { DataAccessFetch } from '../lib/services/DataAccessFetch.js';
    import { errorMessage } from '../lib/services/ToastDialoguer.js';

    import Title from '../components/snippets/Page_Title.svelte';
    import Main from '../components/Main.svelte';
    import Nav from '../components/Nav.svelte';
    import Loading from '../components/snippets/Loading.svelte';

    const dataAccess = new DataAccessFetch();

    // Etiqueta legible para cada tipo de alerta generado en DevicesManager.listenHeartbeat.
    const TYPE_LABELS = {
        ip_no_configurada: 'IP no configurada',
        nombre_no_coincide: 'Nombre no coincide'
    };

    $: appName = $APP_NAME;
    let comp = 'Alertas';

    let ready = false;
    let alerts = [];

    async function fetchAlerts()
    {
        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.getData(`${BACK_PATH_}/alerts`);

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
            return;
        }

        alerts = (await serverResponse.response.json())['response'];
    }

    onMount(async () =>
    {
        await withMinDelay(async () =>
        {
            let user = await requirePermission(PERMISSIONS.VIEW_DEVICES);
            if(user)
            {
                await fetchAlerts();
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

            <Nav currentView={'alertas'} />

            {#if !ready}

            <Loading />

            {:else}

            <div class="flex justify-between items-center px-2">
                <h1 class="text-2xl font-bold">Alertas</h1>
                <button on:click={fetchAlerts} class="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600">
                    Actualizar
                </button>
            </div>

            {#if alerts.length === 0}
            <p class="mx-2 italic text-gray-600">No hay alertas.</p>
            {:else}
            <div class="mx-2 overflow-x-auto">
                <table class="w-full text-left bg-slate-100 rounded-lg overflow-hidden">
                    <thead class="bg-slate-300">
                        <tr>
                            <th class="p-2">Tipo</th>
                            <th class="p-2">IP</th>
                            <th class="p-2">Nombre reportado</th>
                            <th class="p-2">Detalle</th>
                            <th class="p-2">Fecha</th>
                        </tr>
                    </thead>
                    <tbody>
                        {#each alerts as alert (alert.id)}
                        <tr class="border-t border-gray-300">
                            <td class="p-2">{TYPE_LABELS[alert.type] ?? alert.type}</td>
                            <td class="p-2">{alert.ip ?? ''}</td>
                            <td class="p-2">{alert.reportedName ?? ''}</td>
                            <td class="p-2 text-sm">{alert.message}</td>
                            <td class="p-2 text-sm">{new Date(alert.createdAt).toLocaleString()}</td>
                        </tr>
                        {/each}
                    </tbody>
                </table>
            </div>
            {/if}

            {/if}

        </div>
    </div>
</Main>
