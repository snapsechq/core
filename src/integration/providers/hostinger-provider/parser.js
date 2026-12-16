export class HostingerParser {
    static parseAssets(items, firewalls = []) {
        if (!Array.isArray(items)) return [];

        const parsedAssets = [];

        for (const item of items) {
            const { type, data } = item;

            if (type === "vps") {
                const parsedVps = this.parseVpsInstance(data, firewalls);
                if (parsedVps) {
                    parsedAssets.push(parsedVps);
                    const ip = parsedVps.metadata.ip;
                    if (ip) {
                        parsedVps.links.push({ type: "ip", value: ip, adapter: "hostinger" });
                        parsedAssets.push({
                            type: "ip",
                            value: ip,
                            links: [{ type: "server", value: parsedVps.value, adapter: "hostinger" }],
                            metadata: {
                                ip,
                                server_id: parsedVps.metadata.id,
                                server_name: parsedVps.value
                            }
                        });
                    }
                }
            } else if (type === "domain") {
                const parsedDomain = this.parseDomain(data);
                if (parsedDomain) parsedAssets.push(parsedDomain);
            } else if (type === "dns") {
                const parsedDns = this.parseDnsRecord(data.domainName, data.record);
                if (parsedDns) {
                    parsedAssets.push(parsedDns);
                    const record = data.record;
                    const content = record.content || record.records?.[0]?.content;
                    if ((record.type === "A" || record.type === "AAAA") && content) {
                        const ipLinks = [...parsedDns.links, { type: "dns", value: parsedDns.value, adapter: "hostinger" }];
                        parsedAssets.push({
                            type: "ip",
                            value: content,
                            links: ipLinks,
                            metadata: { ip: content }
                        });
                    }
                }
            } else if (type === "ssl") {
                const parsedSsl = this.parseSslCertificate(data);
                if (parsedSsl) parsedAssets.push(parsedSsl);
            } else if (type === "policy") {
                const parsedPolicy = this.parsePolicy(data);
                if (parsedPolicy) parsedAssets.push(parsedPolicy);
            }
        }

        return parsedAssets;
    }

    static parseVpsInstance(vps, firewalls = []) {
        if (!vps) return null;

        const getIpString = (ip) => {
            if (!ip) return null;
            if (typeof ip === "string") return ip;
            if (Array.isArray(ip)) return ip.length > 0 ? (ip[0].address || ip[0]) : null;
            return ip.address || null;
        };

        const ipString = getIpString(vps.ip) || getIpString(vps.ipv4);
        let name = vps.hostname || vps.name;
        if (name && typeof name === "string") {
            name = name.split(".")[0];
        }

        const links = [];
        if (vps.firewall_group_id !== null && vps.firewall_group_id !== undefined) {
            const matchedFirewall = firewalls.find((fw) => String(fw.id) === String(vps.firewall_group_id));
            if (matchedFirewall) {
                links.push({ type: "policy", value: matchedFirewall.name, adapter: "hostinger" });
            }
        }

        return {
            type: "server",
            value: name,
            links,
            metadata: {
                id: vps.id,
                name,
                ip: ipString,
                ipv6: getIpString(vps.ipv6),
                status: vps.state || vps.status,
                state: vps.state || vps.status,
                os: vps.template?.name || vps.os,
                node: vps.node || null,
                firewall_enabled: vps.firewall_group_id !== null && vps.firewall_group_id !== undefined
            }
        };
    }

    static parseDomain(domain) {
        if (!domain) return null;
        const name = domain.name || domain.domain;
        return {
            type: "subdomain",
            value: name,
            links: [],
            metadata: {
                id: domain.id,
                name,
                status: domain.status,
                registration_date: domain.registration_date || domain.created_at,
                expiration_date: domain.expiration_date || domain.expires_at
            }
        };
    }

    static parseDnsRecord(domainName, record) {
        if (!record) return null;
        const content = record.content || record.records?.[0]?.content;
        const name = record.name === "@" ? domainName : `${record.name}.${domainName}`;

        const links = [];
        if (domainName) links.push({ type: "subdomain", value: domainName, adapter: "hostinger" });
        if (name && name !== domainName) links.push({ type: "subdomain", value: name, adapter: "hostinger" });
        if ((record.type === "A" || record.type === "AAAA") && content) {
            links.push({ type: "ip", value: content, adapter: "hostinger" });
        }

        return {
            type: "dns",
            value: name,
            links,
            metadata: {
                id: record.id || `${domainName}-${record.type}-${record.name}`,
                domain: domainName,
                name: record.name,
                type: record.type,
                content,
                ttl: record.ttl
            }
        };
    }

    static parseSslCertificate(cert) {
        if (!cert) return null;
        const domain = cert.domain || cert.name;
        return {
            type: "certificate",
            value: domain,
            links: domain ? [{ type: "subdomain", value: domain, adapter: "hostinger" }] : [],
            metadata: {
                id: cert.id,
                domain,
                status: cert.status,
                issuer: cert.issuer,
                valid_from: cert.valid_from,
                valid_until: cert.valid_until
            }
        };
    }

    static parsePolicy(policy) {
        if (!policy) return null;
        const rules = (policy.rules || []).map((rule) => ({
            id: String(rule.id),
            protocol: rule.protocol,
            port: rule.port,
            source: rule.source,
            action: rule.action
        }));

        return {
            type: "policy",
            value: policy.name,
            links: [],
            metadata: {
                id: policy.id,
                name: policy.name,
                rules
            }
        };
    }
}
