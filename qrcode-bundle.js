import * as QRCode from "https://esm.sh/qrcode@1.5.4?bundle";

window.QRCodeLib = QRCode.default ?? QRCode;
const app = document.createElement("script");
app.src = "script.js";
document.body.appendChild(app);
