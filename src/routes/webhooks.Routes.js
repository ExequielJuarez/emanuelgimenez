const express = require("express");
const router = express.Router();
const webhook = require("../controllers/webhookController");

// WhatsApp, Instagram y Facebook (app de Meta)
router.get("/meta", webhook.verificarMeta);
router.post("/meta", webhook.recibirMeta);

// Telegram
router.post("/telegram/:id", webhook.recibirTelegram);

module.exports = router;
