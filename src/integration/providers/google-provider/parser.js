export class GoogleParser {
    static parseAssets(items) {
        if (!Array.isArray(items)) return [];

        const parsedAssets = [];

        for (const item of items) {
            const raw = item.adapterData || item.data || item;

            if (item.type === "employee") {
                parsedAssets.push({
                    type: "employee",
                    value: item.value || raw.primaryEmail || raw.id,
                    links: [],
                    metadata: {
                        userId: raw.id,
                        email: raw.primaryEmail,
                        name: raw.name?.fullName,
                        givenName: raw.name?.givenName,
                        familyName: raw.name?.familyName,
                        isAdmin: raw.isAdmin,
                        isDelegatedAdmin: raw.isDelegatedAdmin,
                        suspended: raw.suspended,
                        suspensionReason: raw.suspensionReason,
                        archived: raw.archived,
                        orgUnitPath: raw.orgUnitPath,
                        is2svEnrolled: raw.isEnrolledIn2Sv,
                        isEnforcedIn2Sv: raw.isEnforcedIn2Sv,
                        isMailboxSetup: raw.isMailboxSetup,
                        creationTime: raw.creationTime,
                        lastLoginTime: raw.lastLoginTime && raw.lastLoginTime !== "1970-01-01T00:00:00.000Z"
                            ? raw.lastLoginTime
                            : null,
                        aliases: raw.aliases || [],
                        customerId: raw.customerId,
                        thumbnailPhotoUrl: raw.thumbnailPhotoUrl,
                        phone: raw.phones?.[0]?.value,
                        title: raw.organizations?.[0]?.title,
                        department: raw.organizations?.[0]?.department
                    }
                });
            } else if (item.type === "employee_group") {
                parsedAssets.push({
                    type: "employee_group",
                    value: item.value || raw.email || raw.id,
                    links: [],
                    metadata: {
                        groupId: raw.id,
                        email: raw.email,
                        name: raw.name,
                        description: raw.description,
                        directMembersCount: raw.directMembersCount != null ? Number(raw.directMembersCount) : undefined,
                        adminCreated: raw.adminCreated,
                        aliases: raw.aliases || [],
                        nonEditableAliases: raw.nonEditableAliases || [],
                        members: raw.members || [],
                        membersCount: (raw.members || []).length
                    }
                });
            } else if (item.type === "domain") {
                parsedAssets.push({
                    type: "subdomain",
                    value: item.value || raw.domainName,
                    links: [],
                    metadata: {
                        domainName: raw.domainName,
                        isPrimary: raw.isPrimary,
                        verified: raw.verified,
                        creationTime: raw.creationTime ? new Date(Number(raw.creationTime)) : undefined,
                        domainAliases: (raw.domainAliases || []).map((a) => ({
                            domainAliasName: a.domainAliasName,
                            verified: a.verified,
                            creationTime: a.creationTime ? new Date(Number(a.creationTime)) : undefined
                        }))
                    }
                });
            } else if (item.type === "shared_drive") {
                parsedAssets.push({
                    type: "shared_drive",
                    value: item.value || raw.id,
                    links: [],
                    metadata: {
                        driveId: raw.id,
                        name: raw.name,
                        createdTime: raw.createdTime,
                        hidden: raw.hidden,
                        restrictions: raw.restrictions,
                        orgUnitId: raw.orgUnitId,
                        colorRgb: raw.colorRgb,
                        themeId: raw.themeId
                    }
                });
            } else if (item.type === "oauth_app") {
                parsedAssets.push({
                    type: "oauth_app",
                    value: item.value || raw.clientId,
                    links: [],
                    metadata: {
                        clientId: raw.clientId,
                        displayText: raw.displayText,
                        nativeApp: raw.nativeApp,
                        anonymous: raw.anonymous,
                        scopes: raw.scopes || [],
                        users: raw.users || []
                    }
                });
            }
        }

        return parsedAssets;
    }
}
