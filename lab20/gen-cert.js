
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const CERT_DIR = path.join(__dirname, 'certs');
const KEY_FILE = path.join(CERT_DIR, 'key.pem');
const CERT_FILE = path.join(CERT_DIR, 'cert.pem');
const CONF_FILE = path.join(CERT_DIR, 'openssl-min.cnf');

const CONFIG = `[req]
distinguished_name = dn
x509_extensions = v3
prompt = no

[dn]
CN = localhost
O = BBMO-01-23

[v3]
subjectAltName = DNS:localhost,IP:127.0.0.1
basicConstraints = CA:FALSE
`;

function findOpenssl() {
    const candidates = [
        'openssl',
        'C:\\Program Files\\Git\\usr\\bin\\openssl.exe',
        'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe',
        'C:\\Program Files (x86)\\Git\\usr\\bin\\openssl.exe',
    ];
    for (const cmd of candidates) {
        try {
            execFileSync(cmd, ['version'], { stdio: 'ignore' });
            return cmd;
        } catch {
            
        }
    }
    return null;
}

function generate() {
    const openssl = findOpenssl();
    if (!openssl) throw new Error('openssl не найден');

    fs.mkdirSync(CERT_DIR, { recursive: true });
    fs.writeFileSync(CONF_FILE, CONFIG);
    execFileSync(openssl, [
        'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
        '-keyout', KEY_FILE, '-out', CERT_FILE,
        '-days', '365', '-config', CONF_FILE,
    ], { stdio: 'ignore' });
}

function ensureCert() {
    if (!fs.existsSync(KEY_FILE) || !fs.existsSync(CERT_FILE)) {
        try {
            generate();
            console.log('[INFO] Самоподписанный сертификат создан в папке certs/');
        } catch (err) {
            console.warn(`[WARN] Не удалось создать сертификат: ${err.message}`);
            return null;
        }
    }
    return { key: fs.readFileSync(KEY_FILE), cert: fs.readFileSync(CERT_FILE) };
}

module.exports = { ensureCert };

if (require.main === module) {
    try {
        generate();
        console.log(`Сертификат создан:\n  ${KEY_FILE}\n  ${CERT_FILE}`);
    } catch (err) {
        console.error(`Ошибка: ${err.message}. Установите Git for Windows (в нём есть openssl) или OpenSSL.`);
        process.exit(1);
    }
}
