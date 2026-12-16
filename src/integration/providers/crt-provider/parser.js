export class CrtParser {
    static parseAssets(data) {
        if (!data || !Array.isArray(data)) {
            return [];
        }

        const domainTracker = new Set();
        const assets = [];

        for (const entry of data) {
            const nameValue = entry.name_value || "";
            const domains = nameValue
                .split("\n")
                .map((d) => d.trim().replace("*.", ""))
                .filter(Boolean);

            for (const domain of domains) {
                if (domainTracker.has(domain)) continue;
                domainTracker.add(domain);

                assets.push({
                    type: "subdomain",
                    value: domain,
                    links: [],
                    metadata: {
                        issuer_ca_id: entry.issuer_ca_id,
                        issuer_name: entry.issuer_name,
                        common_name: entry.common_name,
                        name_value: entry.name_value,
                        crt_id: entry.id,
                        entry_timestamp: entry.entry_timestamp,
                        not_before: entry.not_before,
                        not_after: entry.not_after,
                        serial_number: entry.serial_number
                    }
                });
            }
        }

        return assets;
    }
}
