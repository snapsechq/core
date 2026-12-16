import tls from "node:tls";
import { BaseProvider } from "../base.provider.js";
import { SslcertParser } from "./parser.js";

const FETCH_TIMEOUT = 10000;

function extractDomains(config = {}, params = {}) {
    const rawList = params.domains || params.assets || config.domains || config.assets || [];
    const list = Array.isArray(rawList) ? rawList : [rawList];
    const single = params.domain || config.domain;
    if (single) list.push(single);

    return [...new Set(
        list
            .map((item) => (typeof item === "string" ? item : item?.value))
            .filter((d) => typeof d === "string" && d.trim())
            .map((d) => d.trim().replace("*.", ""))
    )];
}

function fetchPeerCertificate(domain, timeout = FETCH_TIMEOUT) {
    return new Promise((resolve, reject) => {
        const socket = tls.connect(
            { host: domain, port: 443, servername: domain, rejectUnauthorized: false },
            () => {
                const cert = socket.getPeerCertificate(true);
                socket.end();
                if (!cert || Object.keys(cert).length === 0) {
                    reject(new Error(`No SSL certificate returned for ${domain}`));
                    return;
                }
                resolve(cert);
            }
        );

        socket.setTimeout(timeout, () => {
            socket.destroy();
            reject(new Error(`TLS timeout for ${domain}`));
        });

        socket.on("error", (err) => {
            socket.destroy();
            reject(err);
        });
    });
}

export class SslcertProvider extends BaseProvider {
    static providerName = "Cert Grabber";

    static {
        this.registerCapability("assets", "getAssets", {
            aliases: ["fetchassets", "fetch-assets", "certificates"],
            description: "Fetch SSL/TLS certificates for target domains and subdomains"
        });
    }

    static async verifyIntegrationConfig() {
        return true;
    }

    static async getAssets(config = {}, params = {}) {
        const domains = extractDomains(config, params);
        if (domains.length === 0) {
            return [];
        }

        const results = await Promise.allSettled(
            domains.map(async (subdomain) => {
                const certificate = await fetchPeerCertificate(subdomain);
                return { subdomain, certificate };
            })
        );

        const validCerts = results
            .filter((r) => r.status === "fulfilled" && r.value)
            .map((r) => r.value);

        return SslcertParser.parseAssets(validCerts);
    }
}
