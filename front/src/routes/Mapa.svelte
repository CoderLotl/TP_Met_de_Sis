<script>
    import { onMount } from 'svelte';
    import { get } from 'svelte/store';
    import { BACK_PATH, APP_NAME } from '../lib/stores/stores.js';

    import { requirePermission, withMinDelay } from '../lib/auth.js';
    import { PERMISSIONS } from '../lib/constants/Permissions.js';
    import { BOX_SIZE, clamp } from '../lib/constants/MapaLayout.js';
    import { DataAccessFetch } from '../lib/services/DataAccessFetch.js';
    import { successMessage, errorMessage } from '../lib/services/ToastDialoguer.js';
    import computer from '../assets/computer.png';

    import Title from '../components/snippets/Page_Title.svelte';
    import Main from '../components/Main.svelte';
    import Nav from '../components/Nav.svelte';
    import Loading from '../components/snippets/Loading.svelte';

    const dataAccess = new DataAccessFetch();

    $: appName = $APP_NAME;
    let comp = 'Mapa';

    let ready = false;
    let areas = [];
    let equipos = [];

    // Siempre arranca seleccionada la primera área de la lista.
    let selectedAreaId = null;
    let areaNameDraft = '';

    $: selectedArea = areas.find(area => area.id === selectedAreaId) ?? null;
    $: equiposDelArea = equipos.filter(equipo => equipo.areaId === selectedAreaId);

    let areaSizeDraft = { width: 0, height: 0 };
    $: areaSizeDraft = selectedArea ? { width: selectedArea.width, height: selectedArea.height } : { width: 0, height: 0 };

    // null = ningún form de equipo abierto, 'new' = alta, <id> = editando ese equipo
    let editingEquipoId = null;
    let equipoForm = { nombre: '', terminal: '', ip: '' };

    // - - - - - - - - - - - - - - - -
    // Plano 2D (drag & drop)

    let canvasEl;
    let dragging = null; // { id, offsetX, offsetY }

    function onBoxPointerDown(e, equipo)
    {
        const rect = e.currentTarget.getBoundingClientRect();
        dragging = { id: equipo.id, offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top };
        e.currentTarget.setPointerCapture(e.pointerId);
    }

    // Mueve el elemento directo por DOM mientras se arrastra (sin pasar por el estado
    // de Svelte en cada pixel); recién al soltar se guarda la posición final.
    function onBoxPointerMove(e, equipo)
    {
        if(!dragging || dragging.id !== equipo.id) return;

        const canvasRect = canvasEl.getBoundingClientRect();
        const x = clamp(e.clientX - canvasRect.left - dragging.offsetX, selectedArea.width - BOX_SIZE);
        const y = clamp(e.clientY - canvasRect.top - dragging.offsetY, selectedArea.height - BOX_SIZE);

        e.currentTarget.style.left = `${x}px`;
        e.currentTarget.style.top = `${y}px`;
    }

    async function onBoxPointerUp(e, equipo)
    {
        if(!dragging || dragging.id !== equipo.id) return;
        dragging = null;

        const x = parseInt(e.currentTarget.style.left) || 0;
        const y = parseInt(e.currentTarget.style.top) || 0;

        equipo.x = x;
        equipo.y = y;

        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.patchData(`${BACK_PATH_}/devices/${equipo.id}`, { x, y });

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
        }
    }

    // Para que un equipo nuevo no caiga apilado sobre los demás en (0,0).
    function nextStaggeredPosition()
    {
        const perRow = Math.max(1, Math.floor(selectedArea.width / (BOX_SIZE + 10)));
        const index = equiposDelArea.length;

        return {
            x: 10 + (index % perRow) * (BOX_SIZE + 10),
            y: 10 + Math.floor(index / perRow) * (BOX_SIZE + 10)
        };
    }

    // Se guarda al perder el foco, igual que el nombre del área.
    async function saveAreaSize()
    {
        if(!selectedArea) return;

        const width = Number(areaSizeDraft.width);
        const height = Number(areaSizeDraft.height);

        if(!(width > 0) || !(height > 0)) return;
        if(width === selectedArea.width && height === selectedArea.height) return;

        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.patchData(`${BACK_PATH_}/areas/${selectedArea.id}`, { width, height });

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
            areaSizeDraft = { width: selectedArea.width, height: selectedArea.height };
            return;
        }

        await fetchAreas();
    }

    function resetEquipoForm()
    {
        equipoForm = { nombre: '', terminal: '', ip: '' };
    }

    function openCreateEquipo()
    {
        resetEquipoForm();
        editingEquipoId = 'new';
    }

    function closeEquipoForm()
    {
        editingEquipoId = null;
        resetEquipoForm();
    }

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

        if(selectedAreaId === null && areas.length > 0)
        {
            selectedAreaId = areas[0].id;
        }
    }

    async function fetchEquipos()
    {
        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.getData(`${BACK_PATH_}/devices`);

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
            return;
        }

        // Los inputs del cuadrado son de texto; null (equipo sin terminal cargado) se
        // normaliza a '' para no mandarlo de vuelta tal cual en el próximo blur.
        let devices = (await serverResponse.response.json())['response'];
        equipos = devices.map(device => ({ ...device, terminal: device.terminal ?? '' }));
    }

    function selectArea(area)
    {
        selectedAreaId = area.id;
        closeEquipoForm();
    }

    async function createArea()
    {
        let nombre = `Área_${areas.length + 1}`;
        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.postData(`${BACK_PATH_}/areas`, { nombre });

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
            return;
        }

        await fetchAreas();
        selectedAreaId = areas[areas.length - 1].id;
    }

    // Se guarda al perder el foco, no en cada tecla, para no saturar al back de PATCHs.
    async function renameArea()
    {
        if(!selectedArea || !areaNameDraft.trim() || areaNameDraft === selectedArea.nombre) return;

        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.patchData(`${BACK_PATH_}/areas/${selectedArea.id}`, { nombre: areaNameDraft });

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
            areaNameDraft = selectedArea.nombre;
            return;
        }

        await fetchAreas();
    }

    async function deleteArea(area)
    {
        if(!confirm(`¿Eliminar el área "${area.nombre}"? Esto solo funciona si no tiene equipos cargados.`)) return;

        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.deleteData(`${BACK_PATH_}/areas/${area.id}`);

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
            return;
        }

        successMessage('Área eliminada.');
        selectedAreaId = null;
        await fetchAreas();
    }

    async function createEquipo()
    {
        let { x, y } = nextStaggeredPosition();
        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.postData(`${BACK_PATH_}/devices`, {
            nombre: equipoForm.nombre,
            terminal: equipoForm.terminal,
            ip: equipoForm.ip,
            areaId: selectedAreaId,
            x, y
        });

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
            return;
        }

        successMessage('Equipo creado.');
        closeEquipoForm();
        await fetchEquipos();
    }

    // Guarda nombre/terminal/ip tal como están en el objeto en memoria —
    // se llama al perder foco cualquiera de los 3 inputs del cuadrado.
    async function saveEquipoField(equipo)
    {
        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.patchData(`${BACK_PATH_}/devices/${equipo.id}`, {
            nombre: equipo.nombre,
            terminal: equipo.terminal,
            ip: equipo.ip
        });

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
        }
    }

    let deleteTarget = null;

    function askDeleteEquipo(equipo)
    {
        deleteTarget = equipo;
    }

    async function confirmDeleteEquipo()
    {
        let equipo = deleteTarget;
        deleteTarget = null;

        let BACK_PATH_ = get(BACK_PATH);
        let serverResponse = await dataAccess.deleteData(`${BACK_PATH_}/devices/${equipo.id}`);

        if(!serverResponse.success)
        {
            errorMessage(serverResponse.errorMsg);
            return;
        }

        successMessage('Equipo eliminado.');
        await fetchEquipos();
    }

    $: areaNameDraft = selectedArea?.nombre ?? '';

    onMount(async () =>
    {
        await withMinDelay(async () =>
        {
            let user = await requirePermission(PERMISSIONS.MANAGE_DEVICES);
            if(user)
            {
                await fetchAreas();
                await fetchEquipos();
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

            <Nav currentView={'mapa'} />

            {#if !ready}

            <Loading />

            {:else}

            <!-- Solapas de áreas -->
            <div class="flex items-center gap-2 px-2 flex-wrap">
                {#each areas as area (area.id)}
                <button on:click={() => selectArea(area)}
                    class="px-4 py-2 rounded-md text-sm font-bold cursor-pointer {selectedAreaId === area.id ? 'bg-blue-500 text-white' : 'bg-slate-300 hover:bg-slate-400'}">
                    {area.nombre}
                </button>
                {/each}
                <button on:click={createArea} class="px-4 py-2 bg-slate-300 rounded-md hover:bg-slate-400 cursor-pointer">
                    + Área
                </button>
            </div>

            {#if selectedArea}
            <div class="flex flex-col gap-4 mx-2 -mt-2">

                <div class="flex flex-col">
                    <div class="flex items-center gap-2 rounded-t-md p-4 bg-slate-300">
                        <input type="text" bind:value={areaNameDraft} on:blur={renameArea}
                            class="text-lg font-bold px-3 py-2 rounded-md border border-gray-300 bg-white" />
                        <button on:click={() => deleteArea(selectedArea)} class="px-3 py-2 bg-red-400 text-white rounded-md hover:bg-red-500">
                            Eliminar área
                        </button>
                    </div>
    
                    <div class="flexitems-center rounded-b-md p-4 bg-slate-300 border-t-4 border-t-slate-500/30">
                        <h2 class="text-lg font-semibold mb-2">
                            Equipos
                        </h2>
                        <button on:click={openCreateEquipo} class="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600">
                            Agregar equipo
                        </button>
                    </div>
                </div>


                <p class="text-sm text-gray-600 -mb-2">
                    Arrastrá los equipos para ubicarlos en el plano.
                </p>

                <div class="flex gap-4 items-center">
                    <label class="flex items-center gap-2 text-sm">
                        Ancho del plano:
                        <input type="number" min="100" step="10" bind:value={areaSizeDraft.width} on:blur={saveAreaSize}
                            class="w-24 px-2 py-1 rounded-md border border-gray-300" />
                    </label>
                    <label class="flex items-center gap-2 text-sm">
                        Alto del plano:
                        <input type="number" min="100" step="10" bind:value={areaSizeDraft.height} on:blur={saveAreaSize}
                            class="w-24 px-2 py-1 rounded-md border border-gray-300" />
                    </label>
                </div>

                <div class="flex justify-center">
                    <!-- Plano 2D: arrastrá los cuadrados para ubicar cada equipo. -->
                    <div bind:this={canvasEl}
                        class="relative bg-slate-50 border border-gray-300 rounded-lg overflow-auto"
                        style="width: 100%; max-width: {selectedArea.width}px; height: {selectedArea.height}px; background-image: radial-gradient(circle, #cbd5e1 1px, transparent 1px); background-size: 24px 24px;">

                        <!-- Equipo representation -->
                        {#each equiposDelArea as equipo (equipo.id)}
                            <div role="button" tabindex="0" aria-label="Arrastrar equipo {equipo.nombre}"
                                on:pointerdown={(e) => onBoxPointerDown(e, equipo)}
                                on:pointermove={(e) => onBoxPointerMove(e, equipo)}
                                on:pointerup={(e) => onBoxPointerUp(e, equipo)}
                                style="position: absolute; left: {equipo.x}px; top: {equipo.y}px; width: {BOX_SIZE}px; height: {BOX_SIZE}px; touch-action: none;"
                                class="relative flex flex-col items-center justify-center gap-1 p-2 bg-blue-100 border-2 border-blue-400 rounded-lg shadow-sm cursor-grab active:cursor-grabbing select-none text-center">

                                <button type="button" aria-label="Eliminar equipo {equipo.nombre}"
                                    on:pointerdown|stopPropagation
                                    on:click|stopPropagation={() => askDeleteEquipo(equipo)}
                                    class="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-red-500 hover:bg-red-600 text-white text-xs leading-none flex items-center justify-center shadow cursor-pointer">
                                    ×
                                </button>

                                <img src={computer} alt="computer">
                                <input type="text" bind:value={equipo.nombre} on:blur={() => saveEquipoField(equipo)}
                                    on:pointerdown|stopPropagation on:pointermove|stopPropagation on:pointerup|stopPropagation
                                    class="w-full text-center text-sm font-semibold leading-tight bg-transparent border-b border-blue-300 focus:outline-none focus:border-blue-600" />
                                <input type="text" placeholder="terminal" bind:value={equipo.terminal} on:blur={() => saveEquipoField(equipo)}
                                    on:pointerdown|stopPropagation on:pointermove|stopPropagation on:pointerup|stopPropagation
                                    class="w-full text-center text-xs leading-tight bg-transparent border-b border-blue-200 focus:outline-none focus:border-blue-600" />
                                <input type="text" bind:value={equipo.ip} on:blur={() => saveEquipoField(equipo)}
                                    on:pointerdown|stopPropagation on:pointermove|stopPropagation on:pointerup|stopPropagation
                                    class="w-full text-center text-xs text-gray-600 bg-transparent border-b border-blue-200 focus:outline-none focus:border-blue-600" />
                            </div>
                        {/each}
                    </div>
    
                    <!-- Create Equipo panel -->
                    {#if editingEquipoId === 'new'}
                        <div class="flex flex-col gap-2 p-4 bg-slate-100 rounded-lg">
                            <h3 class="font-bold">Nuevo equipo</h3>
                            <div class="flex gap-2 flex-wrap">
                                <input type="text" placeholder="Nombre" bind:value={equipoForm.nombre} class="px-3 py-2 rounded-md border border-gray-300" />
                                <input type="text" placeholder="Terminal (opcional)" bind:value={equipoForm.terminal} class="px-3 py-2 rounded-md border border-gray-300" />
                                <input type="text" placeholder="IP" bind:value={equipoForm.ip} class="px-3 py-2 rounded-md border border-gray-300" />
                            </div>
                            <div class="flex gap-2 mt-2">
                                <button on:click={createEquipo} class="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600">Crear</button>
                                <button on:click={closeEquipoForm} class="px-4 py-2 bg-slate-300 rounded-md hover:bg-slate-400">Cancelar</button>
                            </div>
                        </div>
                    {/if}
                </div>
            </div>
            {:else}
            <p class="mx-2 italic text-gray-600">No hay áreas creadas todavía.</p>
            {/if}

            {/if}

        </div>
    </div>

    <!-- Modal de confirmación de borrado -->
    {#if deleteTarget}
    <div class="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
        <div class="flex flex-col gap-4 p-6 bg-white rounded-lg shadow-lg max-w-sm">
            <p>¿Eliminar el equipo <strong>{deleteTarget.nombre}</strong>?</p>
            <div class="flex gap-2 justify-end">
                <button on:click={() => deleteTarget = null} class="px-4 py-2 bg-slate-300 rounded-md hover:bg-slate-400">
                    Cancelar
                </button>
                <button on:click={confirmDeleteEquipo} class="px-4 py-2 bg-red-500 text-white rounded-md hover:bg-red-600">
                    Eliminar
                </button>
            </div>
        </div>
    </div>
    {/if}
</Main>
