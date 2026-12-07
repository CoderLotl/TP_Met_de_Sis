<script>
    import { onMount, onDestroy } from 'svelte';
    import { navigate } from 'svelte-routing';
    import { get } from 'svelte/store';
    import { BACK_PATH, BASE_PATH, APP_NAME } from '../lib/stores/stores.js';

    import { requireAuth, withMinDelay } from '../lib/auth.js';
    import { DataAccessFetch } from '../lib/services/DataAccessFetch.js';
    import { errorMessage, successMessage } from '../lib/services/ToastDialoguer.js';

    import { BOX_SIZE } from '../lib/constants/MapaLayout.js';

    import Title from '../components/snippets/Page_Title.svelte';
    import Main from '../components/Main.svelte';
    import Nav from '../components/Nav.svelte';
    import Loading from '../components/snippets/Loading.svelte';

    const dataAccess = new DataAccessFetch();
    let currentUser = null;
    let ready = false;

    // Un equipo se considera "online" si mandó un heartbeat dentro de esta ventana.
    const OFFLINE_THRESHOLD_MS = 5000;
    const POLL_INTERVAL_MS = 2000;

    $: appName = $APP_NAME;
    let comp = 'Main Board';

    $: equiposOnline = equipos.filter(equipo => equipo.status === 'online').length;
    $: equiposOffline = equipos.filter(equipo => equipo.status === 'offline').length;

    let timer = null;
    let equipos = [];
    let areas = [];
    let listening = true;
    let networkErrorShown = false;

    // Agrupa los equipos configurados por área, en el mismo orden en que vinieron las áreas.
    $: groupedEquipos = areas.map(area => ({
        id: area.id,
        nombre: area.nombre,
        width: area.width,
        height: area.height,
        equipos: equipos.filter(equipo => equipo.areaId === area.id)
    }));

    function formatUptime(totalSeconds)
    {
        totalSeconds = totalSeconds ?? 0;
        const hours = Math.floor(totalSeconds / 3600);
        const mins = Math.floor((totalSeconds % 3600) / 60);
        const seconds = Math.floor(totalSeconds % 60);
        return { hours, mins, seconds };
    }

    function bytesToMB(bytes)
    {
        return bytes != null ? Math.round(bytes / (1024 * 1024)) : 0;
    }

    function bytesToGB(bytes)
    {
        return Math.round((bytes ?? 0) / (1024 * 1024 * 1024) * 10) / 10;
    }

    function mapDisk(disk)
    {
        const total = disk.stats?.total ?? 0;
        const free = disk.stats?.free ?? 0;
        const used = Math.max(0, total - free);

        return {
            letter: disk.volumeLetter,
            usedGB: bytesToGB(used),
            totalGB: bytesToGB(total),
            percent: total > 0 ? Math.round((used / total) * 100) : 0
        };
    }

    function mapDevice(device)
    {
        const lastUpdate = new Date(device.lastUpdate).getTime();
        const status = (Date.now() - lastUpdate) < OFFLINE_THRESHOLD_MS ? 'online' : 'offline';

        return {
            nombre: device.nombre,
            ip: device.ip,
            areaId: device.areaId,
            x: device.x ?? 0,
            y: device.y ?? 0,
            status,
            uptime: formatUptime(device.uptime),
            resources: {
                ram: device.totalmem ? Math.round((1 - device.freemem / device.totalmem) * 100) : 0,
                ramUsedMB: bytesToMB(device.totalmem - device.freemem),
                ramTotalMB: bytesToMB(device.totalmem),
                cpu: device.cpu != null ? Math.round(device.cpu * 100) : 0
            },
            disks: (device.disks ?? []).map(mapDisk)
        };
    }

    // Detalle que hoy se mostraba en la tarjeta grande, ahora como tooltip del cuadrado.
    function tooltipFor(equipo)
    {
        if(equipo.status !== 'online') return `${equipo.nombre} (${equipo.ip}) — offline`;

        const u = equipo.uptime;
        const uptimeStr = `${u.hours}h ${u.mins}m ${u.seconds}s`;
        let lines = [
            `IP: ${equipo.ip}`,
            `Uptime: ${uptimeStr}`,
            `RAM: ${equipo.resources.ram}% (${equipo.resources.ramUsedMB}/${equipo.resources.ramTotalMB} MB)`,
            `CPU: ${equipo.resources.cpu}%`
        ];

        equipo.disks.forEach(disk => lines.push(`Disco ${disk.letter}: ${disk.usedGB}/${disk.totalGB} GB`));

        return lines.join('\n');
    }

    async function fetchDevices()
    {
        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.getData(`${BACK_PATH_}/devices`);

        if(!serverResponse.success)
        {
            if(serverResponse.status === 401 || serverResponse.status === 403)
            {
                stopPolling();
                let BASE_PATH_ = get(BASE_PATH);
                navigate(`${BASE_PATH_}/`, { replace: true });
                return;
            }

            // Fallas de red reales (PC suspendida, wifi caído, etc.) se reintentan solas en
            // el próximo poll — avisamos una sola vez por corte, no en cada tick de 2s.
            if(!networkErrorShown)
            {
                networkErrorShown = true;
                errorMessage(serverResponse.errorMsg);
            }
            return;
        }

        if(networkErrorShown)
        {
            networkErrorShown = false;
            successMessage('Conexión restablecida.');
        }

        let devices = (await serverResponse.response.json())['response'];
        equipos = devices.map(mapDevice);
    }

    // Se consulta en cada poll junto con /devices — así el cartel de "pausado" se
    // actualiza solo si alguien lo prende/apaga desde Administración mientras mirás esto.
    async function fetchListening()
    {
        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.getData(`${BACK_PATH_}/devices/listening`);

        if(serverResponse.success)
        {
            listening = (await serverResponse.response.json())['response'].listening;
        }
    }

    async function poll()
    {
        await fetchDevices();
        await fetchListening();
    }

    function stopPolling()
    {
        if(timer)
        {
            clearInterval(timer);
            timer = null;
        }
    }

    // Las áreas cambian solo cuando alguien las edita desde el panel de Mapa —
    // alcanza con traerlas una vez al entrar, no hace falta pollearlas cada 2s.
    async function fetchAreas()
    {
        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.getData(`${BACK_PATH_}/areas`);

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
            return;
        }

        areas = (await serverResponse.response.json())['response'];
    }

    onMount(async () =>
    {
        currentUser = await withMinDelay(async () =>
        {
            let user = await requireAuth();
            if(user)
            {
                await fetchAreas();
                await poll();
            }
            return user;
        });

        ready = true;
        if(!currentUser) return;

        timer = setInterval(poll, POLL_INTERVAL_MS);
    });

    onDestroy(() =>
    {
        stopPolling();
    });
</script>

<Title {appName} {comp} />

<Main>
    <div class="flex w-screen h-screen p-8 bg-slate-900 items-center justify-center">
        <div class="flex flex-col p-4 w-full h-full bg-slate-200 rounded-lg shadow-md items-center justify-center gap-4">

            <Nav currentView={'home'} />
            
            {#if !ready}

            <Loading />

            {:else}

            {#if !listening}
            <div class="flex w-full bg-red-600 text-white font-bold rounded-lg p-2 justify-center">
                ⚠ Monitoreo pausado — el registro de heartbeats está detenido desde Administración.
            </div>
            {/if}

            <!-- Barra de estados -->
            <div class="flex w-full bg-slate-400 rounded-lg justify-around p-2 font-bold items-center">
                <div class="rounded-lg border-x-8 border-blue-600 pt-2 px-8 bg-slate-300">
                    Total Equipos
                    <div class="text-center text-2xl text-blue-400">
                        {equipos.length}
                    </div>
                </div>
                <div class="rounded-lg border-x-8 border-blue-600 pt-2 px-8 bg-slate-300">
                    Equipos Online
                    <div class="text-center text-2xl text-green-400/80">
                        {equiposOnline}
                    </div>
                </div>
                <div class="rounded-lg border-x-8 border-blue-600 pt-2 px-8 bg-slate-300">
                    Equipos Offline
                    <div class="text-center text-2xl text-red-400/80">
                        {equiposOffline}
                    </div>
                </div>
            </div>

            <!-- Display de Equipos, agrupados por área, en el mismo plano que se arma en /mapa -->
            <div class="flex flex-col w-full h-full bg-slate-400 rounded-lg py-6 px-4 gap-6 overflow-y-auto">
                {#each groupedEquipos as grupo (grupo.id)}

                <div class="flex flex-col gap-2">
                    <h2 class="text-lg font-bold text-slate-100">{grupo.nombre}</h2>
                    {#if grupo.equipos.length === 0}
                    <p class="text-slate-300 italic">Sin equipos configurados.</p>
                    {:else}
                    <div class="relative bg-slate-50 border border-gray-300 rounded-lg overflow-auto"
                        style="width: 100%; max-width: {grupo.width}px; height: {grupo.height}px; background-image: radial-gradient(circle, #cbd5e1 1px, transparent 1px); background-size: 24px 24px;">

                        {#each grupo.equipos as equipo (equipo.nombre)}
                        <div title={tooltipFor(equipo)}
                            style="position: absolute; left: {equipo.x}px; top: {equipo.y}px; width: {BOX_SIZE}px; height: {BOX_SIZE}px;"
                            class="flex flex-col items-center justify-center gap-1 p-2 rounded-lg shadow-sm text-center
                                {equipo.status === 'online' ? 'bg-green-100 border-2 border-green-500' : 'bg-red-100 border-2 border-red-400'}">
                            <span class="font-semibold text-sm leading-tight wrap-break-word">{equipo.nombre}</span>
                            <span class="flex items-center gap-1 text-xs {equipo.status === 'online' ? 'text-green-700' : 'text-red-600 italic'}">
                                <span class="relative flex size-2">
                                    <span class="absolute inline-flex h-full w-full rounded-full opacity-75 {equipo.status === 'online' ? 'bg-green-600 animate-ping' : ''}"></span>
                                    <span class="relative inline-flex size-2 rounded-full {equipo.status === 'online' ? 'bg-green-600' : 'bg-red-500'}"></span>
                                </span>
                                {equipo.status}
                            </span>
                        </div>
                        {/each}
                    </div>
                    {/if}
                </div>

                {/each}
            </div>

            {/if}

        </div>
    </div>
</Main>
