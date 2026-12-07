import { DataAccessFetch } from "./services/DataAccessFetch.js";
import { BACK_PATH, APP_NAME } from "./stores/stores.js";
import { get } from 'svelte/store';

let dataAccess = new DataAccessFetch();

// Trae nombre y favicon configurados desde el panel de Administración (tabla
// "settings" en el back). Se llama una sola vez al arrancar la SPA (ver App.svelte).
export async function LoadAppSettings()
{
    let BACK_PATH_ = get(BACK_PATH);
    let serverResponse = await dataAccess.getData(`${BACK_PATH_}` + '/settings');

    if(!serverResponse.success)
    {
        APP_NAME.set('<un_nombre_original>');
        return;
    }

    let settings = (await serverResponse.response.json())['response'];
    APP_NAME.set(settings.appName);

    if(settings.favicon)
    {
        let link = document.querySelector('link[rel="icon"]');
        if(link) link.href = settings.favicon;
    }
}
