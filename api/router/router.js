import express from 'express';
import { ResponseManager } from '../services/ResponseManager.js';
import { MainManager } from '../managers/MainManager.js';
import { DevicesManager } from '../managers/DevicesManager.js';
import { SessionsManager } from '../managers/SessionsManager.js';
import { UsersManager } from '../managers/UsersManager.js';
import { AreasManager } from '../managers/AreasManager.js';
import { AlertsManager } from '../managers/AlertsManager.js';
import { SettingsManager } from '../managers/SettingsManager.js';
import { requireAuth, requirePermission, logAction } from '../middlewares/AuthMiddleware.js';
import { PERMISSIONS } from '../constants/Permissions.js';

const router = express.Router();
const devicesManager = new DevicesManager();
const sessionsManager = new SessionsManager();

router.get('/test', (req, res) =>
{
    return ResponseManager.ReturnResponse(req, res, 'Server online.');
});

router.get('/', (req, res) =>
{
    return MainManager.ReturnToFront(req, res);
});

// Público: hace falta mostrar nombre/favicon antes de loguearse (ver Login.svelte).
router.get('/settings', (req, res) =>
{
    return SettingsManager.getSettings(req, res);
});

router.patch('/settings', requireAuth(sessionsManager), requirePermission(PERMISSIONS.ADMIN), logAction, (req, res) =>
{
    return SettingsManager.updateSettings(req, res);
});

// --- /user ---
const userRouter = express.Router();

userRouter.post('/register', requireAuth(sessionsManager), requirePermission(PERMISSIONS.MANAGE_USERS), logAction, (req, res) =>
{
    return MainManager.RegisterUser(req, res);
});

userRouter.post('/login', (req, res) =>
{
    return MainManager.loginUser(req, res, sessionsManager);
});

userRouter.post('/logout', (req, res) =>
{
    return MainManager.logoutUser(req, res, sessionsManager);
});

userRouter.get('/me', requireAuth(sessionsManager), (req, res) =>
{
    return ResponseManager.ReturnResponse(req, res, {
        userId: req.userId,
        user: req.user.user,
        permissionKey: req.user.permissionKey
    });
});

userRouter.get('/', requireAuth(sessionsManager), requirePermission(PERMISSIONS.MANAGE_USERS), (req, res) =>
{
    return UsersManager.listUsers(req, res);
});

userRouter.patch('/:id', requireAuth(sessionsManager), requirePermission(PERMISSIONS.MANAGE_USERS), logAction, (req, res) =>
{
    return UsersManager.updateUser(req, res);
});

userRouter.delete('/:id', requireAuth(sessionsManager), requirePermission(PERMISSIONS.MANAGE_USERS), logAction, (req, res) =>
{
    return UsersManager.deleteUser(req, res);
});

router.use('/user', userRouter);

// --- /devices ---
const devicesRouter = express.Router();

devicesRouter.post('/heartbeat', (req, res) =>
{
    return devicesManager.listenHeartbeat(req, res);
});

devicesRouter.get('/', requireAuth(sessionsManager), requirePermission(PERMISSIONS.VIEW_DEVICES), (req, res) =>
{
    return devicesManager.getDevicesData(req, res);
});

// Lectura con VIEW_DEVICES (como el resto de los GET de este archivo) — así
// cualquiera que vea el dashboard puede saber si el registro está pausado,
// no solo quien tiene ADMIN. Cambiarlo sí requiere ADMIN (ver el PATCH).
devicesRouter.get('/listening', requireAuth(sessionsManager), requirePermission(PERMISSIONS.VIEW_DEVICES), (req, res) =>
{
    return devicesManager.getListening(req, res);
});

devicesRouter.patch('/listening', requireAuth(sessionsManager), requirePermission(PERMISSIONS.ADMIN), logAction, (req, res) =>
{
    return devicesManager.setListening(req, res);
});

devicesRouter.post('/', requireAuth(sessionsManager), requirePermission(PERMISSIONS.MANAGE_DEVICES), logAction, (req, res) =>
{
    return devicesManager.createEquipo(req, res);
});

devicesRouter.patch('/:id', requireAuth(sessionsManager), requirePermission(PERMISSIONS.MANAGE_DEVICES), logAction, (req, res) =>
{
    return devicesManager.updateEquipo(req, res);
});

devicesRouter.delete('/:id', requireAuth(sessionsManager), requirePermission(PERMISSIONS.MANAGE_DEVICES), logAction, (req, res) =>
{
    return devicesManager.deleteEquipo(req, res);
});

router.use('/devices', devicesRouter);

// --- /areas ---
const areasRouter = express.Router();

areasRouter.get('/', requireAuth(sessionsManager), requirePermission(PERMISSIONS.VIEW_DEVICES), (req, res) =>
{
    return AreasManager.listAreas(req, res);
});

areasRouter.post('/', requireAuth(sessionsManager), requirePermission(PERMISSIONS.MANAGE_DEVICES), logAction, (req, res) =>
{
    return AreasManager.createArea(req, res);
});

areasRouter.patch('/:id', requireAuth(sessionsManager), requirePermission(PERMISSIONS.MANAGE_DEVICES), logAction, (req, res) =>
{
    return AreasManager.updateArea(req, res);
});

areasRouter.delete('/:id', requireAuth(sessionsManager), requirePermission(PERMISSIONS.MANAGE_DEVICES), logAction, (req, res) =>
{
    return AreasManager.deleteArea(req, res);
});

router.use('/areas', areasRouter);

// --- /alerts ---
const alertsRouter = express.Router();

alertsRouter.get('/', requireAuth(sessionsManager), requirePermission(PERMISSIONS.VIEW_DEVICES), (req, res) =>
{
    return AlertsManager.listAlerts(req, res);
});

router.use('/alerts', alertsRouter);

// Fallback SPA: cualquier otro GET no capturado arriba sirve el front,
// para que recargar una ruta profunda (ej. /home) en producción no 404ee.
router.get('/*splat', (req, res) =>
{
    return MainManager.ReturnToFront(req, res);
});

export default router;
