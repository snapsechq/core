export class CensysParser {
    static parseAssets(data) {
        if (!data || !Array.isArray(data)) {
            return [];
        }

        const domainTracker = new Set();
        const certTracker = new Set();
        const assets = [];

        for (const hit of data) {
            const fingerprint = hit.fingerprint_sha256;
            const serialNumber = hit.parsed?.serial_number;

            if (fingerprint && !certTracker.has(fingerprint)) {
                certTracker.add(fingerprint);

                const links = [];
                if (Array.isArray(hit.names)) {
                    const linkedDomains = new Set();
                    for (const name of hit.names) {
                        const subdomain = name.replace("*.", "");
                        if (subdomain && !linkedDomains.has(subdomain)) {
                            linkedDomains.add(subdomain);
                            links.push({ type: "subdomain", value: subdomain, adapter: "censys" });
                        }
                    }
                }

                assets.push({
                    type: "certificate",
                    value: serialNumber || fingerprint,
                    links,
                    metadata: {
                        fingerprint,
                        issuer: hit.parsed?.issuer,
                        common_name: hit.parsed?.subject?.common_name?.[0],
                        subject_organization: hit.parsed?.subject?.organization?.[0],
                        subject_country: hit.parsed?.subject?.country?.[0],
                        alt_names: hit.names,
                        not_before: hit.parsed?.validity?.start,
                        not_after: hit.parsed?.validity?.end,
                        issuer_name: hit.parsed?.issuer,
                        serial_number: serialNumber
                    }
                });
            }

            if (Array.isArray(hit.names)) {
                for (const name of hit.names) {
                    const subdomain = name.replace("*.", "");
                    if (!subdomain || domainTracker.has(subdomain)) continue;
                    domainTracker.add(subdomain);

                    assets.push({
                        type: "subdomain",
                        value: subdomain,
                        links: fingerprint && serialNumber
                            ? [{ type: "certificate", value: serialNumber, adapter: "censys" }]
                            : [],
                        metadata: {
                            fingerprint,
                            issuer: hit.parsed?.issuer,
                            validity: {
                                start: hit.parsed?.validity?.start,
                                end: hit.parsed?.validity?.end
                            },
                            not_before: hit.parsed?.validity?.start,
                            not_after: hit.parsed?.validity?.end
                        }
                    });
                }
            }
        }

        return assets;
    }
}
