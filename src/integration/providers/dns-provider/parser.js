export class DnsParser {
    static getRootDomain(domain) {
        if (!domain) return domain;
        const parts = domain.split(".");
        if (parts.length <= 2) return domain;
        const ROOT_REGEX = /^(?:www\.)?[a-zA-Z0-9-]+\.[a-zA-Z]{2,}$/i;
        if (ROOT_REGEX.test(domain)) return domain;
        return parts.slice(-2).join(".");
    }

    static parseAssets(data, domain) {
        if (!data || typeof data !== "object") return [];

        const assets = [];
        const resolvedFrom = this.getRootDomain(domain);

        for (const [type, records] of Object.entries(data)) {
            if (!Array.isArray(records) || records.length === 0) continue;

            for (const record of records) {
                let value;
                let metadata = {
                    record_type: type,
                    resolved_from: domain,
                    root_domain: resolvedFrom
                };

                if (type === "A" || type === "AAAA") {
                    value = record;
                    metadata.ip_address = value;
                    const links = [];
                    if (domain) links.push({ type: "subdomain", value: domain, adapter: "dns" });
                    if (value) links.push({ type: "ip", value, adapter: "dns" });
                    assets.push({ type: "dns", value, links, metadata });
                } else if (type === "CNAME") {
                    value = record;
                    metadata.cname = value;
                    assets.push({
                        type: "dns",
                        value,
                        links: domain ? [{ type: "subdomain", value: domain, adapter: "dns" }] : [],
                        metadata
                    });
                } else if (type === "MX") {
                    value = record.exchange;
                    metadata.priority = record.priority;
                    metadata.exchange = record.exchange;
                    assets.push({
                        type: "dns",
                        value,
                        links: domain ? [{ type: "subdomain", value: domain, adapter: "dns" }] : [],
                        metadata
                    });
                } else if (type === "TXT") {
                    value = Array.isArray(record) ? record.join(" ") : record;
                    metadata.text_data = value;
                    assets.push({
                        type: "dns",
                        value,
                        links: domain ? [{ type: "subdomain", value: domain, adapter: "dns" }] : [],
                        metadata
                    });
                } else if (type === "NS") {
                    value = record;
                    metadata.nameserver = value;
                    assets.push({
                        type: "dns",
                        value,
                        links: domain ? [{ type: "subdomain", value: domain, adapter: "dns" }] : [],
                        metadata
                    });
                } else if (type === "SOA") {
                    value = record.nsname;
                    metadata = {
                        ...metadata,
                        nsname: record.nsname,
                        hostmaster: record.hostmaster,
                        serial: record.serial,
                        refresh: record.refresh,
                        retry: record.retry,
                        expire: record.expire,
                        minttl: record.minttl
                    };
                    assets.push({
                        type: "dns",
                        value,
                        links: domain ? [{ type: "subdomain", value: domain, adapter: "dns" }] : [],
                        metadata
                    });
                } else if (type === "SRV") {
                    value = record.name;
                    metadata = {
                        ...metadata,
                        priority: record.priority,
                        weight: record.weight,
                        port: record.port,
                        target: record.name
                    };
                    assets.push({
                        type: "dns",
                        value,
                        links: domain ? [{ type: "subdomain", value: domain, adapter: "dns" }] : [],
                        metadata
                    });
                } else if (type === "CAA") {
                    value = record.issue || record.issuewild || record.iodef;
                    metadata = {
                        ...metadata,
                        critical: record.critical,
                        issue: record.issue,
                        issuewild: record.issuewild,
                        iodef: record.iodef
                    };
                    if (value) {
                        assets.push({
                            type: "dns",
                            value,
                            links: domain ? [{ type: "subdomain", value: domain, adapter: "dns" }] : [],
                            metadata
                        });
                    }
                }
            }
        }

        return assets;
    }
}
