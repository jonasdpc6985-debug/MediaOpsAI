// Cria o .env com chaves seguras na primeira execução (usado pelo "Iniciar MediaOps.bat").
const c = require("crypto"), fs = require("fs");
if (fs.existsSync(".env")) process.exit(0);
let s = fs.readFileSync(".env.example", "utf8");
s = s.replace(/^ENCRYPTION_KEY=.*$/m, "ENCRYPTION_KEY=" + c.randomBytes(32).toString("base64"))
     .replace(/^SESSION_SECRET=.*$/m, "SESSION_SECRET=" + c.randomBytes(32).toString("hex"))
     .replace(/^CRON_SECRET=.*$/m, "CRON_SECRET=" + c.randomBytes(16).toString("hex"));
fs.writeFileSync(".env", s);
console.log("Configuracao criada.");
