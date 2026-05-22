const { Client, LocalAuth } = require('whatsapp-web.js');
const express = require('express');
const qrcode = require('qrcode');
const path = require('path');
const fs = require('fs'); // 🗄️ FILE SYSTEM ADD KORA HOLO
const app = express();
const port = 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(__dirname));

// ==========================================
// 🗄️ PERMANENT FILE DATABASE (AUTO-SAVE)
// ==========================================
const dbFile = path.join(__dirname, 'database.json');

// Default database structure
let db = {
    customers: [
        { id: 1, name: "Tech Solutions", username: "tech@gmail.com", password: "user123", activeDate: "2025-05-20", expiryDate: "2026-05-20", status: "Active" },
        { id: 2, name: "Rentocart Official", username: "rentocart@gmail.com", password: "rentocart123", activeDate: "2024-01-01", expiryDate: "2030-12-31", status: "Active" }
    ],
    reports: {}
};

// Start korar somoy file theke data pore nibe (Data konodin muchbe na)
if (fs.existsSync(dbFile)) {
    db = JSON.parse(fs.readFileSync(dbFile));
} else {
    fs.writeFileSync(dbFile, JSON.stringify(db, null, 2));
}

// Data change holei sathe sathe hard-disk e save korbe
function saveDatabase() {
    fs.writeFileSync(dbFile, JSON.stringify(db, null, 2));
}

let clientSessions = new Map(); 
const wpClients = new Map();  
const qrDataMap = new Map();  
const statusMap = new Map();  

function initWhatsAppForUser(username) {
    if (wpClients.has(username)) return; 
    statusMap.set(username, "Initializing Engine...");
    const safeSessionId = username.replace(/[^a-zA-Z0-9]/g, "_");

    const client = new Client({
        authStrategy: new LocalAuth({ clientId: `session_${safeSessionId}` }),
        puppeteer: { headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] }
    });

    client.on('qr', (qr) => { qrDataMap.set(username, qr); statusMap.set(username, "Waiting for Scan 🔄"); });
    client.on('ready', () => { statusMap.set(username, "Connected (Active)"); qrDataMap.delete(username); });
    client.on('disconnected', () => { statusMap.set(username, "Disconnected (Inactive)"); qrDataMap.delete(username); wpClients.delete(username); });
    client.initialize().catch(() => statusMap.set(username, "Engine Error ❌"));
    
    wpClients.set(username, client);
}

// ==========================================
// 🔒 LOGIN APIS
// ==========================================
app.post('/api/admin-login', (req, res) => {
    if (req.body.username === 'admin' && req.body.password === 'rentocart@2026') {
        res.json({ success: true, token: "admin-master-secure-token-2026" });
    } else { res.status(401).json({ success: false, error: 'Invalid Admin Credentials' }); }
});

app.post('/api/client-login', (req, res) => {
    const inputUser = req.body.username ? req.body.username.trim().toLowerCase() : "";
    const inputPass = req.body.password ? req.body.password.trim() : "";

    let user = db.customers.find(u => u.username.trim().toLowerCase() === inputUser && u.password.trim() === inputPass);
    
    if (user) {
        if (user.status !== "Active") return res.status(403).json({ success: false, error: 'Account Inactive' });
        const token = Math.random().toString(36).substring(2);
        clientSessions.set(token, user.username); 
        res.json({ success: true, token: token, bizName: user.name });
    } else { res.status(401).json({ success: false, error: 'Wrong ID or Password!' }); }
});

// ==========================================
// 🛠️ ADMIN & CUSTOMER APIS
// ==========================================
app.get('/api/admin/customers', (req, res) => { res.json(db.customers); });

app.post('/api/admin/add-customer', (req, res) => {
    let newUser = req.body;
    newUser.id = db.customers.length > 0 ? Math.max(...db.customers.map(u => u.id)) + 1 : 1;
    db.customers.push(newUser);
    saveDatabase(); // 💾 SATHE SATHE SAVE
    res.json({ success: true });
});

app.post('/api/admin/delete-customer', (req, res) => {
    db.customers = db.customers.filter(u => u.id !== req.body.id);
    saveDatabase(); // 💾 SATHE SATHE SAVE
    res.json({ success: true });
});

app.get('/api/client/engine-status', async (req, res) => {
    const username = clientSessions.get(req.query.token);
    if (!username) return res.status(403).json({ error: "Session Expired" });
    if (!wpClients.has(username) && statusMap.get(username) !== "Engine Paused") initWhatsAppForUser(username);

    let currentStatus = statusMap.get(username) || "Disconnected (Inactive)";
    let qrCodeBase64 = "";
    const targetRawQr = qrDataMap.get(username);
    if (targetRawQr) qrCodeBase64 = await qrcode.toDataURL(targetRawQr);
    res.json({ status: currentStatus, qrCode: qrCodeBase64 });
});

app.get('/api/client/reports', (req, res) => {
    const username = clientSessions.get(req.query.token);
    let reports = db.reports[username] || {};
    
    let totalSuccess = 0, totalFailed = 0;
    let templateDetails = [];

    for (let [tempName, counts] of Object.entries(reports)) {
        totalSuccess += counts.success;
        totalFailed += counts.failed;
        templateDetails.push({ template: tempName, success: counts.success, failed: counts.failed });
    }

    res.json({ totalSuccess, totalFailed, templateDetails });
});

app.post('/api/send-message', async (req, res) => {
    const { number, message, username, templateName } = req.body;
    let tName = templateName || "General Broadcast"; 

    if (!db.reports[username]) db.reports[username] = {};
    if (!db.reports[username][tName]) db.reports[username][tName] = { success: 0, failed: 0 };

    const clientInstance = wpClients.get(username);
    if (!clientInstance || statusMap.get(username) !== "Connected (Active)") {
        db.reports[username][tName].failed++;
        saveDatabase(); // 💾 SATHE SATHE SAVE
        return res.status(503).json({ success: false });
    }
    try {
        let sanitized = number.toString().replace(/[^\d]/g, '');
        if (sanitized.length === 10) sanitized = '91' + sanitized;
        await clientInstance.sendMessage(sanitized + "@c.us", message);
        db.reports[username][tName].success++;
        saveDatabase(); // 💾 SATHE SATHE SAVE
        res.json({ success: true });
    } catch (err) {
        db.reports[username][tName].failed++;
        saveDatabase(); // 💾 SATHE SATHE SAVE
        res.status(500).json({ success: false });
    }
});

app.listen(port, () => console.log(`🚀 Rentocart Engine Live on Port: ${port}`));