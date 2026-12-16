function parseCsvLine(line) {
    const result = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (ch === "," && !inQuotes) {
            result.push(current.trim());
            current = "";
        } else {
            current += ch;
        }
    }
    result.push(current.trim());
    return result;
}

export class GsheetParser {
    static parseAssets(csvText) {
        if (!csvText || typeof csvText !== "string") return [];

        const lines = csvText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);

        if (lines.length < 2) return [];

        const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
        const typeIdx = headers.indexOf("type");
        const valueIdx = headers.indexOf("value");
        const assets = [];

        for (let i = 1; i < lines.length; i++) {
            const cols = parseCsvLine(lines[i]);
            const row = {};
            headers.forEach((h, idx) => {
                if (h) row[h] = cols[idx] ?? "";
            });

            const value = valueIdx >= 0 ? cols[valueIdx] : (cols[0] || "");
            const type = (typeIdx >= 0 && cols[typeIdx]) ? cols[typeIdx] : "subdomain";
            if (!value) continue;

            assets.push({
                type,
                value,
                links: [],
                metadata: row
            });
        }

        return assets;
    }
}
