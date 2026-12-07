import { ResponseManager } from "../services/ResponseManager.js";
import { DataAccess } from "../services/DataAccess.js";
import { Logger } from "../services/Logger.js";
import { Validator } from "../services/Validator.js";

const FLUSH_INTERVAL_MS = 5 * 60 * 1000;

const EQUIPO_COLUMN_VALIDATORS = {
    nombre: Validator.isNonEmptyString,
    terminal: value => value === null || typeof value === 'string',
    ip: Validator.isValidIp,
    areaId: Validator.isValidId,
    x: value => Number.isFinite(Number(value)),
    y: value => Number.isFinite(Number(value))
};

const LIVE_STATE_COLUMNS = ['lastUpdate', 'firstBeat', 'uptime', 'totalmem', 'freemem', 'cpu', 'disks'];

export class DevicesManager
{
    equipos;          // Map<ip, equipo> — estado en memoria, fuente de verdad en caliente.
    listening;
    alertedIps;        // IPs ya alertadas por no estar configuradas (hasta que se resuelva o reinicie el server).
    alertedMismatches; // IPs ya alertadas por nombre reportado distinto al configurado.
    flushTimer;

    constructor()
    {
        this.equipos = new Map();
        // Arranca siempre en off: hay que habilitarlo a propósito vía /devices/listening.
        this.listening = false;
        this.alertedIps = new Set();
        this.alertedMismatches = new Set();

        this.loadFromDb();
        this.flushTimer = setInterval(() => this.flushToDb(), FLUSH_INTERVAL_MS);
    }

    // - - - - - - - - - - - - - - - -
    // Memoria <-> base

    loadFromDb()
    {
        let rows = DataAccess.select('equipos');

        for(let row of rows)
        {
            row.disks = row.disks ? JSON.parse(row.disks) : null;
            this.equipos.set(row.ip, row);
        }
    }

    // Pisa el último estado conocido de cada equipo en su fila. No es un historial:
    // es solo para no perder el último valor ante un reinicio del server.
    flushToDb()
    {
        for(let equipo of this.equipos.values())
        {
            DataAccess.update('equipos',
                LIVE_STATE_COLUMNS,
                [
                    equipo.lastUpdate,
                    equipo.firstBeat,
                    equipo.uptime,
                    equipo.totalmem,
                    equipo.freemem,
                    equipo.cpu,
                    equipo.disks ? JSON.stringify(equipo.disks) : null
                ],
                ['id'], [equipo.id]
            );
        }
    }

    stopFlushing()
    {
        clearInterval(this.flushTimer);
    }

    insertAlert(type, ip, reportedName, message)
    {
        DataAccess.insert('alerts', ['type', 'ip', 'reportedName', 'message', 'createdAt'],
        [
            type,
            ip,
            reportedName ?? null,
            message,
            new Date().toISOString()
        ]);
    }

    // - - - - - - - - - - - - - - - -
    // Heartbeat

    listenHeartbeat(req, res)
    {
        if(!this.listening)
        {
            // Registro pausado: se le confirma 200 al agente para que no vea caído
            // al servidor, pero no se toca el Map ni se valida nada del payload.
            return ResponseManager.ReturnResponse(req, res, '');
        }

        let deviceData = ResponseManager.GetRequest(req);

        if(!Validator.isNonEmptyString(deviceData.ip))
        {
            return ResponseManager.ReturnResponse(req, res, '');
        }

        let equipo = this.equipos.get(deviceData.ip);

        if(!equipo)
        {
            if(!this.alertedIps.has(deviceData.ip))
            {
                this.alertedIps.add(deviceData.ip);
                this.insertAlert('ip_no_configurada', deviceData.ip, deviceData.name,
                    `Se recibió un heartbeat de la IP ${deviceData.ip} (nombre reportado: "${deviceData.name}"), que no está en la lista de equipos configurados.`);
            }

            // No se agrega dinámicamente: la lista de equipos ya no es dinámica.
            return ResponseManager.ReturnResponse(req, res, '');
        }

        if(Validator.isNonEmptyString(deviceData.name) && deviceData.name !== equipo.nombre && !this.alertedMismatches.has(deviceData.ip))
        {
            this.alertedMismatches.add(deviceData.ip);
            this.insertAlert('nombre_no_coincide', deviceData.ip, deviceData.name,
                `El equipo configurado como "${equipo.nombre}" (${deviceData.ip}) está reportando con el nombre "${deviceData.name}".`);
        }

        const now = new Date().toISOString();

        equipo.lastUpdate = now;
        if(!equipo.firstBeat) equipo.firstBeat = now;
        equipo.uptime = deviceData.uptime ?? null;
        equipo.totalmem = deviceData.totalmem ?? null;
        equipo.freemem = deviceData.freemem ?? null;
        equipo.cpu = deviceData.cpu ?? null;
        equipo.disks = deviceData.disks ?? null;

        return ResponseManager.ReturnResponse(req, res, '');
    }

    getDevicesData(req, res)
    {
        return ResponseManager.ReturnResponse(req, res, Array.from(this.equipos.values()));
    }

    getListening(req, res)
    {
        return ResponseManager.ReturnResponse(req, res, { listening: this.listening });
    }

    setListening(req, res)
    {
        let params = ResponseManager.GetRequest(req);
        let enabled = params['enabled'];

        if(!Validator.isBoolean(enabled))
        {
            return ResponseManager.ReturnResponse(req, res, 'enabled must be a boolean', 400);
        }

        this.listening = enabled;
        return ResponseManager.ReturnResponse(req, res, { listening: this.listening });
    }

    // - - - - - - - - - - - - - - - -
    // ABM de equipos

    createEquipo(req, res)
    {
        let fields = ResponseManager.GetRequest(req);

        if(!Validator.isNonEmptyString(fields.nombre))
        {
            return ResponseManager.ReturnResponse(req, res, 'Nombre is required', 400);
        }

        if(!Validator.isValidIp(fields.ip))
        {
            return ResponseManager.ReturnResponse(req, res, 'A valid IP is required', 400);
        }

        if(!Validator.isValidId(fields.areaId))
        {
            return ResponseManager.ReturnResponse(req, res, 'Invalid areaId', 400);
        }

        if(this.equipos.has(fields.ip))
        {
            return ResponseManager.ReturnResponse(req, res, 'IP already in use', 400);
        }

        let matchingAreas = DataAccess.select('areas', ['id'], ['id'], [fields.areaId]);

        if(matchingAreas.length === 0)
        {
            return ResponseManager.ReturnResponse(req, res, 'Area not found', 400);
        }

        try
        {
            let terminal = Validator.isNonEmptyString(fields.terminal) ? fields.terminal : null;
            let areaId = Number(fields.areaId);
            let x = Number(fields.x) || 0;
            let y = Number(fields.y) || 0;

            let columns = ['nombre', 'terminal', 'ip', 'areaId', 'x', 'y'];
            let values = [fields.nombre, terminal, fields.ip, areaId, x, y];

            let result = DataAccess.insert('equipos', columns, values);

            this.equipos.set(fields.ip, {
                id: result.lastInsertRowid,
                nombre: fields.nombre,
                terminal,
                ip: fields.ip,
                areaId, x, y,
                lastUpdate: null, firstBeat: null, uptime: null, totalmem: null, freemem: null, cpu: null, disks: null
            });

            return ResponseManager.ReturnResponse(req, res, 'Equipo created successfully', 200);
        }
        catch(error)
        {
            Logger.log(`Error creating equipo: ${error.message}`);
            return ResponseManager.ReturnResponse(req, res, 'Error creating equipo', 500);
        }
    }

    updateEquipo(req, res)
    {
        let id = req.params.id;

        if(!Validator.isValidId(id))
        {
            return ResponseManager.ReturnResponse(req, res, 'Invalid equipo id', 400);
        }

        let existingRows = DataAccess.select('equipos', [], ['id'], [id]);

        if(existingRows.length === 0)
        {
            return ResponseManager.ReturnResponse(req, res, 'Equipo not found', 404);
        }

        let existing = existingRows[0];

        let fields = ResponseManager.GetRequest(req);
        let setColumns = Object.keys(fields).filter(column => column in EQUIPO_COLUMN_VALIDATORS);

        if(setColumns.length === 0)
        {
            return ResponseManager.ReturnResponse(req, res, 'No valid fields to update', 400);
        }

        for(let column of setColumns)
        {
            if(!EQUIPO_COLUMN_VALIDATORS[column](fields[column]))
            {
                return ResponseManager.ReturnResponse(req, res, `Invalid value for field "${column}"`, 400);
            }
        }

        if(setColumns.includes('ip') && fields.ip !== existing.ip && this.equipos.has(fields.ip))
        {
            return ResponseManager.ReturnResponse(req, res, 'IP already in use', 400);
        }

        if(setColumns.includes('areaId'))
        {
            let matchingAreas = DataAccess.select('areas', ['id'], ['id'], [fields.areaId]);

            if(matchingAreas.length === 0)
            {
                return ResponseManager.ReturnResponse(req, res, 'Area not found', 400);
            }
        }

        try
        {
            let setValues = setColumns.map(column =>
            {
                if(column === 'areaId') return Number(fields.areaId);
                if(column === 'x' || column === 'y') return Number(fields[column]);
                return fields[column];
            });

            DataAccess.update('equipos', setColumns, setValues, ['id'], [id]);

            // Refleja el cambio en memoria; si cambió la IP, la clave del Map cambia con ella.
            let inMemory = this.equipos.get(existing.ip);

            if(inMemory)
            {
                this.equipos.delete(existing.ip);

                setColumns.forEach((column, index) =>
                {
                    inMemory[column] = setValues[index];
                });

                this.equipos.set(inMemory.ip, inMemory);
            }

            return ResponseManager.ReturnResponse(req, res, 'Equipo updated successfully', 200);
        }
        catch(error)
        {
            Logger.log(`Error updating equipo: ${error.message}`);
            return ResponseManager.ReturnResponse(req, res, 'Error updating equipo', 500);
        }
    }

    deleteEquipo(req, res)
    {
        let id = req.params.id;

        if(!Validator.isValidId(id))
        {
            return ResponseManager.ReturnResponse(req, res, 'Invalid equipo id', 400);
        }

        let existingRows = DataAccess.select('equipos', [], ['id'], [id]);

        if(existingRows.length === 0)
        {
            return ResponseManager.ReturnResponse(req, res, 'Equipo not found', 404);
        }

        try
        {
            DataAccess.delete('equipos', ['id'], [id]);

            let ip = existingRows[0].ip;
            this.equipos.delete(ip);
            this.alertedIps.delete(ip);
            this.alertedMismatches.delete(ip);

            return ResponseManager.ReturnResponse(req, res, 'Equipo deleted successfully', 200);
        }
        catch(error)
        {
            Logger.log(`Error deleting equipo: ${error.message}`);
            return ResponseManager.ReturnResponse(req, res, 'Error deleting equipo', 500);
        }
    }
}
