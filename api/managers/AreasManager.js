import { ResponseManager } from "../services/ResponseManager.js";
import { DataAccess } from "../services/DataAccess.js";
import { Logger } from "../services/Logger.js";
import { Validator } from "../services/Validator.js";

const isPositiveSize = value => Number.isFinite(Number(value)) && Number(value) > 0;

const AREA_COLUMN_VALIDATORS = {
    nombre: Validator.isNonEmptyString,
    width: isPositiveSize,
    height: isPositiveSize
};

export class AreasManager
{
    static listAreas(req, res)
    {
        let areas = DataAccess.select('areas');
        return ResponseManager.ReturnResponse(req, res, areas);
    }

    static createArea(req, res)
    {
        let fields = ResponseManager.GetRequest(req);

        if(!Validator.isNonEmptyString(fields.nombre))
        {
            return ResponseManager.ReturnResponse(req, res, 'Nombre is required', 400);
        }

        try
        {
            DataAccess.insert('areas', ['nombre'], [fields.nombre]);
            return ResponseManager.ReturnResponse(req, res, 'Area created successfully', 200);
        }
        catch(error)
        {
            Logger.log(`Error creating area: ${error.message}`);
            return ResponseManager.ReturnResponse(req, res, 'Error creating area', 500);
        }
    }

    static updateArea(req, res)
    {
        let id = req.params.id;

        if(!Validator.isValidId(id))
        {
            return ResponseManager.ReturnResponse(req, res, 'Invalid area id', 400);
        }

        let fields = ResponseManager.GetRequest(req);
        let setColumns = Object.keys(fields).filter(column => column in AREA_COLUMN_VALIDATORS);

        if(setColumns.length === 0)
        {
            return ResponseManager.ReturnResponse(req, res, 'No valid fields to update', 400);
        }

        for(let column of setColumns)
        {
            if(!AREA_COLUMN_VALIDATORS[column](fields[column]))
            {
                return ResponseManager.ReturnResponse(req, res, `Invalid value for field "${column}"`, 400);
            }
        }

        try
        {
            let setValues = setColumns.map(column => (column === 'width' || column === 'height') ? Number(fields[column]) : fields[column]);
            DataAccess.update('areas', setColumns, setValues, ['id'], [id]);
            return ResponseManager.ReturnResponse(req, res, 'Area updated successfully', 200);
        }
        catch(error)
        {
            Logger.log(`Error updating area: ${error.message}`);
            return ResponseManager.ReturnResponse(req, res, 'Error updating area', 500);
        }
    }

    // No se permite borrar un área con equipos adentro — sin cascada automática,
    // para no borrar/huerfanar equipos configurados por accidente.
    static deleteArea(req, res)
    {
        let id = req.params.id;

        if(!Validator.isValidId(id))
        {
            return ResponseManager.ReturnResponse(req, res, 'Invalid area id', 400);
        }

        let equiposEnArea = DataAccess.select('equipos', ['id'], ['areaId'], [id]);

        if(equiposEnArea.length > 0)
        {
            return ResponseManager.ReturnResponse(req, res, 'El área tiene equipos asociados', 400);
        }

        try
        {
            DataAccess.delete('areas', ['id'], [id]);
            return ResponseManager.ReturnResponse(req, res, 'Area deleted successfully', 200);
        }
        catch(error)
        {
            Logger.log(`Error deleting area: ${error.message}`);
            return ResponseManager.ReturnResponse(req, res, 'Error deleting area', 500);
        }
    }
}
