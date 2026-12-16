function formatIssuer(issuer) {
    if (typeof issuer === "string") return issuer;
    if (issuer && typeof issuer === "object") {
        return Object.entries(issuer)
            .map(([key, value]) => `${key}=${value}`)
            .join(", ");
    }
    return issuer;
}

export class SslcertParser {
    static parseAssets(data) {
        if (!Array.isArray(data)) return [];

        const assets = [];

        for (const item of data) {
            const { subdomain, certificate } = item || {};
            if (!certificate) continue;

            const links = subdomain
                ? [{ type: "subdomain", value: subdomain, adapter: "sslcert" }]
                : [];

            assets.push({
                type: "certificate",
                value: certificate.serialNumber || subdomain,
                links,
                metadata: {
                    common_name: certificate.subject?.CN,
                    alt_names: certificate.subjectaltname
                        ? certificate.subjectaltname.split(",").map((s) => s.trim().replace("DNS:", ""))
                        : [],
                    issuer_name: formatIssuer(certificate.issuer),
                    issuer: certificate.issuer,
                    valid_from: certificate.valid_from,
                    valid_to: certificate.valid_to,
                    serial_number: certificate.serialNumber
                }
            });
        }

        return assets;
    }
}
