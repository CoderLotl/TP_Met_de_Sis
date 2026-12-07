import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
// DB_PATH permite apuntar a otra base (los tests usan una copia temporal).
const dbPath = process.env.DB_PATH || path.join(__dirname, '../db/db.db');

export class DataAccess
{
    static db = new DatabaseSync(dbPath);

    static
    {
        this.db.exec(`CREATE TABLE IF NOT EXISTS "login_history" (
            "id"        INTEGER NOT NULL,
            "userId"    INTEGER NOT NULL,
            "clientIp"  TEXT,
            "userAgent" TEXT,
            "lang"      TEXT,
            "createdAt" TEXT NOT NULL,
            PRIMARY KEY("id" AUTOINCREMENT)
        )`);

        this.db.exec(`CREATE TABLE IF NOT EXISTS "action_logs" (
            "id"        INTEGER NOT NULL,
            "userId"    INTEGER NOT NULL,
            "endpoint"  TEXT NOT NULL,
            "method"    TEXT NOT NULL,
            "clientIp"  TEXT,
            "userAgent" TEXT,
            "lang"      TEXT,
            "createdAt" TEXT NOT NULL,
            PRIMARY KEY("id" AUTOINCREMENT)
        )`);

        let userColumns = this.db.prepare('PRAGMA table_info(users)').all();
        let hasDeletedColumn = userColumns.some(column => column.name === 'deleted');

        if(!hasDeletedColumn)
        {
            this.db.exec('ALTER TABLE users ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0');
        }

        // width/height son el tamaño en px del plano 2D de esa área (Mapa.svelte / Home.svelte);
        // el default es el que usaban las constantes fijas antes de poder editarse por área.
        this.db.exec(`CREATE TABLE IF NOT EXISTS "areas" (
            "id"     INTEGER NOT NULL,
            "nombre" TEXT NOT NULL,
            "width"  INTEGER NOT NULL DEFAULT 1800,
            "height" INTEGER NOT NULL DEFAULT 700,
            PRIMARY KEY("id" AUTOINCREMENT)
        )`);

        let areaColumns = this.db.prepare('PRAGMA table_info(areas)').all();

        if(!areaColumns.some(column => column.name === 'width'))
        {
            this.db.exec('ALTER TABLE areas ADD COLUMN width INTEGER NOT NULL DEFAULT 1800');
        }

        if(!areaColumns.some(column => column.name === 'height'))
        {
            this.db.exec('ALTER TABLE areas ADD COLUMN height INTEGER NOT NULL DEFAULT 700');
        }

        // El estado "vivo" (lastUpdate en adelante) se pisa con cada heartbeat en memoria
        // y se vuelca acá cada tanto (ver DevicesManager.flushToDb) — no es un historial,
        // es nada más el último valor conocido, para no perderlo entre reinicios del server.
        this.db.exec(`CREATE TABLE IF NOT EXISTS "equipos" (
            "id"         INTEGER NOT NULL,
            "nombre"     TEXT NOT NULL,
            "terminal"   TEXT,
            "ip"         TEXT NOT NULL UNIQUE,
            "areaId"     INTEGER NOT NULL,
            "x"          INTEGER NOT NULL DEFAULT 0,
            "y"          INTEGER NOT NULL DEFAULT 0,
            "lastUpdate" TEXT,
            "firstBeat"  TEXT,
            "uptime"     REAL,
            "totalmem"   REAL,
            "freemem"    REAL,
            "cpu"        REAL,
            "disks"      TEXT,
            PRIMARY KEY("id" AUTOINCREMENT),
            FOREIGN KEY("areaId") REFERENCES "areas"("id")
        )`);

        // Separada de Logger (logs.txt): eso es para errores de programación/back,
        // esto es para problemas de los equipos en sí — pensada para mostrarse en el front.
        this.db.exec(`CREATE TABLE IF NOT EXISTS "alerts" (
            "id"           INTEGER NOT NULL,
            "type"         TEXT NOT NULL,
            "ip"           TEXT,
            "reportedName" TEXT,
            "message"      TEXT NOT NULL,
            "createdAt"    TEXT NOT NULL,
            PRIMARY KEY("id" AUTOINCREMENT)
        )`);

        // Fila única (id=1) con la config editable desde el panel de Administración:
        // nombre de la app y favicon (favicon como data URI, no un archivo aparte).
        this.db.exec(`CREATE TABLE IF NOT EXISTS "settings" (
            "id"      INTEGER NOT NULL,
            "appName" TEXT,
            "favicon" TEXT,
            PRIMARY KEY("id")
        )`);

        let settingsRow = this.db.prepare('SELECT id FROM settings WHERE id = 1').get();

        if(!settingsRow)
        {
            this.db.exec('INSERT INTO settings (id, appName, favicon) VALUES (1, NULL, NULL)');
        }
    }

    static select(table, columns = [], whereColumns = [], whereValues = [])
    {
        let query = `SELECT ${columns.length > 0 ? columns.join(', ') : '*'} FROM ${table}`;

        if(whereColumns.length > 0 && whereValues.length > 0)
        {
            let whereClauses = whereColumns.map((col, index) => `${col} = ?`);
            query += ` WHERE ${whereClauses.join(' AND ')}`;
        }

        return this.db.prepare(query).all(...whereValues);
    }

    static insert(table, columns = [], values = [])
    {
        let query = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${values.map(() => '?').join(', ')})`;
        return this.db.prepare(query).run(...values);
    }

    static update(table, setColumns = [], setValues = [], whereColumns = [], whereValues = [])
    {
        let setClauses = setColumns.map((col, index) => `${col} = ?`);
        let query = `UPDATE ${table} SET ${setClauses.join(', ')}`;

        if(whereColumns.length > 0 && whereValues.length > 0)
        {
            let whereClauses = whereColumns.map((col, index) => `${col} = ?`);
            query += ` WHERE ${whereClauses.join(' AND ')}`;
        }

        return this.db.prepare(query).run(...setValues, ...whereValues);
    }

    static delete(table, whereColumns = [], whereValues = [])
    {
        let query = `DELETE FROM ${table}`;

        if(whereColumns.length > 0 && whereValues.length > 0)
        {
            let whereClauses = whereColumns.map((col, index) => `${col} = ?`);
            query += ` WHERE ${whereClauses.join(' AND ')}`;
        }

        return this.db.prepare(query).run(...whereValues);
    }
}