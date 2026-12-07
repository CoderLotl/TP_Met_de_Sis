import { ResponseManager } from "../services/ResponseManager.js";
import { DataAccess } from "../services/DataAccess.js";

export class AlertsManager
{
    static listAlerts(req, res)
    {
        let alerts = DataAccess.select('alerts');
        alerts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        return ResponseManager.ReturnResponse(req, res, alerts);
    }
}
