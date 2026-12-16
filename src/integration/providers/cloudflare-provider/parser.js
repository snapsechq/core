export class CloudflareParser {
    static parseAssets(items) {
        if (!Array.isArray(items)) return [];

        const parsedAssets = [];

        for (const item of items) {
            const raw = item.adapterData || item.data || item;

            if (item.type === "employee") {
                parsedAssets.push({
                    type: "employee",
                    value: item.value || raw.email,
                    links: [],
                    metadata: {
                        userId: raw.id,
                        name: raw.name,
                        email: raw.email,
                        status: raw.status,
                        isEnrolled: raw.is_enrolled,
                        mfaEnabled: raw.mfa_enabled,
                        lastSeen: raw.last_seen || raw.created_at,
                        createdAt: raw.created_at
                    }
                });
            } else if (item.type === "dns") {
                const dnsLinks = [];
                if (raw.name) dnsLinks.push({ type: "subdomain", value: raw.name, adapter: "cloudflare" });
                if ((raw.type === "A" || raw.type === "AAAA") && raw.content) {
                    dnsLinks.push({ type: "ip", value: raw.content, adapter: "cloudflare" });
                }

                const dnsValue = item.value || raw.content;
                parsedAssets.push({
                    type: "dns",
                    value: dnsValue,
                    links: dnsLinks,
                    metadata: {
                        recordId: raw.id,
                        name: raw.name,
                        content: raw.content,
                        proxied: raw.proxied,
                        ttl: raw.ttl,
                        zoneId: raw.zone_id,
                        zoneName: raw.zone_name,
                        resolved_from: raw.name,
                        root_domain: raw.zone_name,
                        record_type: raw.type
                    }
                });

                if (raw.type === "A" || raw.type === "AAAA") {
                    const ipLinks = [...dnsLinks];
                    if (dnsValue) ipLinks.push({ type: "dns", value: dnsValue, adapter: "cloudflare" });
                    parsedAssets.push({
                        type: "ip",
                        value: raw.content,
                        links: ipLinks,
                        metadata: { ip_address: raw.content }
                    });

                    if (raw.name) {
                        const subdomainLinks = [];
                        if (raw.content) subdomainLinks.push({ type: "ip", value: raw.content, adapter: "cloudflare" });
                        if (dnsValue) subdomainLinks.push({ type: "dns", value: dnsValue, adapter: "cloudflare" });
                        parsedAssets.push({
                            type: "subdomain",
                            value: raw.name,
                            links: subdomainLinks,
                            metadata: {
                                name: raw.name,
                                root_domain: raw.zone_name,
                                proxied: raw.proxied
                            }
                        });
                    }
                }
            } else if (item.type === "application") {
                const links = [];
                if (raw.domain) links.push({ type: "subdomain", value: raw.domain, adapter: "cloudflare" });
                parsedAssets.push({
                    type: "application",
                    value: item.value || raw.domain || raw.name || raw.id,
                    links,
                    metadata: {
                        id: raw.id,
                        name: raw.name,
                        domain: raw.domain,
                        type: raw.type,
                        app_type: raw.app_type,
                        created_at: raw.created_at,
                        updated_at: raw.updated_at,
                        aud: raw.aud,
                        session_duration: raw.session_duration
                    }
                });
            }
        }

        return parsedAssets;
    }
}
