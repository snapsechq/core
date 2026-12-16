export class HackerTargetParser {
    static parseAssets(data, domain) {
        if (!data || typeof data !== "string") {
            return [];
        }

        const assets = [];
        for (const line of data.split("\n")) {
            const parts = line.split(",");
            if (parts.length < 2) continue;
            const [host, ip] = parts.map((p) => p.trim());
            if (!host || (domain && !host.includes(domain))) continue;

            assets.push({
                type: "subdomain",
                value: host,
                links: [],
                metadata: { ip }
            });
        }
        return assets;
    }
}
