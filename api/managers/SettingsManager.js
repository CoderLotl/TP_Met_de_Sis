import { ResponseManager } from "../services/ResponseManager.js";
import { DataAccess } from "../services/DataAccess.js";
import { Logger } from "../services/Logger.js";
import { Validator } from "../services/Validator.js";

const DEFAULT_APP_NAME = 'Monitor de Equipos';
const MAX_FAVICON_LENGTH = 500 * 1024;
const FAVICON_DATA_URI_PATTERN = /^data:image\/(png|x-icon|vnd\.microsoft\.icon|svg\+xml|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/;

export class SettingsManager
{
    static getSettings(req, res)
    {
        let row = DataAccess.select('settings', [], ['id'], [1])[0];

        return ResponseManager.ReturnResponse(req, res, {
            appName: row?.appName || DEFAULT_APP_NAME,
            favicon: row?.favicon || null
        });
    }

    static updateSettings(req, res)
    {
        let fields = ResponseManager.GetRequest(req);
        let setColumns = [];
        let setValues = [];

        if('appName' in fields)
        {
            setColumns.push('appName');
            setValues.push(Validator.isNonEmptyString(fields.appName) ? fields.appName.trim() : null);
        }

        if('favicon' in fields)
        {
            let favicon = fields.favicon;

            if(favicon === null || favicon === '')
            {
                favicon = null;
            }
            else
            {
                if(typeof favicon !== 'string' || favicon.length > MAX_FAVICON_LENGTH)
                {
                    return ResponseManager.ReturnResponse(req, res, 'El favicon es demasiado pesado', 400);
                }

                if(!FAVICON_DATA_URI_PATTERN.test(favicon))
                {
                    return ResponseManager.ReturnResponse(req, res, 'El favicon tiene que ser una imagen (PNG, ICO, SVG, JPEG, GIF o WEBP)', 400);
                }
            }

            setColumns.push('favicon');
            setValues.push(favicon);
        }

        if(setColumns.length === 0)
        {
            return ResponseManager.ReturnResponse(req, res, 'No valid fields to update', 400);
        }

        try
        {
            DataAccess.update('settings', setColumns, setValues, ['id'], [1]);
            return SettingsManager.getSettings(req, res);
        }
        catch(error)
        {
            Logger.log(`Error updating settings: ${error.message}`);
            return ResponseManager.ReturnResponse(req, res, 'Error updating settings', 500);
        }
    }
}
